/**
 * scripts/lib/diff-verify.mjs
 *
 * Taskless diff and Verification Pyramid helpers for standalone execution
 * (`gate-qa.mjs --diff`, `playbook gate --diff`, and `playbook verify`).
 */

import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import {
  checkStructuralHealth,
  inspectDiffStructured,
  isInspectableCodePath,
  isTestFilePath,
  stripStringsAndComments,
  TEST_SKIP_OR_ONLY_REGEX,
} from './anti-slop.mjs';
import { createDiagnostic, toSarifLog } from './error-catalog.mjs';
import { executePyramid, readScripts, resolveStepTimeoutMs } from './pyramid.mjs';
import { inspectBacklogReleaseIntegrity } from './task-inspection.mjs';
import { c, printHeader } from './terminal.mjs';

const TYPE_EVASION_REGEX = /\bas\s+(?:unknown|any)\s+as\b/;

function runGit(projectRoot, args) {
  const result = spawnSync('git', args, {
    cwd: projectRoot,
    encoding: 'utf8',
    timeout: 15000,
    maxBuffer: 10 * 1024 * 1024,
  });

  if (result.error || result.status !== 0) {
    return {
      ok: false,
      stdout: result.stdout || '',
      stderr: result.stderr || '',
      error: result.error?.message || (result.stderr || '').trim() || `git exited with ${result.status}`,
    };
  }

  return { ok: true, stdout: result.stdout || '', stderr: result.stderr || '', error: null };
}

export function getOutputFormat(argv = []) {
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--json') return 'json';
    if (argv[i] === '--sarif') return 'sarif';
    if (argv[i] === '--format' && argv[i + 1]) return argv[i + 1].toLowerCase();
    if (argv[i].startsWith('--format=')) return argv[i].slice('--format='.length).toLowerCase();
  }
  return 'text';
}

export function getBaseRef(argv = []) {
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--base' && argv[i + 1]) return argv[++i];
    if (argv[i].startsWith('--base=')) return argv[i].slice('--base='.length);
  }
  return null;
}

function splitNullLines(raw) {
  return (raw || '')
    .split('\0')
    .filter(Boolean)
    .map((file) => file.replace(/\\/g, '/'));
}

export function collectDiffContext(projectRoot, options = {}) {
  const baseRef = options.baseRef || null;
  const warnings = [];

  const inWorkTree = runGit(projectRoot, ['rev-parse', '--is-inside-work-tree']);
  if (!inWorkTree.ok || inWorkTree.stdout.trim() !== 'true') {
    if (baseRef) {
      return {
        isGitRepo: false,
        hasHead: false,
        baseRef,
        changedFiles: [],
        untrackedFiles: [],
        diffText: '',
        warnings,
        error: `cannot resolve --base "${baseRef}" outside a git repository`,
      };
    }
    warnings.push('git repository not detected; diff-level inspection skipped, running static structural and pyramid checks.');
    return {
      isGitRepo: false,
      hasHead: false,
      baseRef: null,
      changedFiles: [],
      untrackedFiles: [],
      diffText: '',
      warnings,
      error: null,
    };
  }

  const headCheck = runGit(projectRoot, ['rev-parse', '--verify', '--quiet', 'HEAD']);
  const hasHead = headCheck.ok;

  if (baseRef) {
    const baseCheck = runGit(projectRoot, ['rev-parse', '--verify', '--quiet', `${baseRef}^{commit}`]);
    if (!baseCheck.ok) {
      return {
        isGitRepo: true,
        hasHead,
        baseRef,
        changedFiles: [],
        untrackedFiles: [],
        diffText: '',
        warnings,
        error: `invalid git base ref "${baseRef}"`,
      };
    }

    const trackedRes = runGit(projectRoot, ['diff', '--name-only', '-z', '--diff-filter=ACMRTUXB', baseRef, '--']);
    const untrackedRes = runGit(projectRoot, ['ls-files', '--others', '--exclude-standard', '-z']);
    const diffRes = runGit(projectRoot, ['diff', baseRef, '--']);

    const untrackedFiles = untrackedRes.ok ? splitNullLines(untrackedRes.stdout) : [];
    const trackedFiles = trackedRes.ok ? splitNullLines(trackedRes.stdout) : [];
    const changedFiles = [...new Set([...trackedFiles, ...untrackedFiles])].sort();

    return {
      isGitRepo: true,
      hasHead,
      baseRef,
      changedFiles,
      untrackedFiles,
      diffText: diffRes.ok ? diffRes.stdout : '',
      warnings,
      error: null,
    };
  }

  const untrackedRes = runGit(projectRoot, ['ls-files', '--others', '--exclude-standard', '-z']);
  const untrackedFiles = untrackedRes.ok ? splitNullLines(untrackedRes.stdout) : [];

  if (hasHead) {
    const trackedRes = runGit(projectRoot, ['diff', '--name-only', '-z', '--diff-filter=ACMRTUXB', 'HEAD', '--']);
    const diffRes = runGit(projectRoot, ['diff', 'HEAD', '--']);
    const trackedFiles = trackedRes.ok ? splitNullLines(trackedRes.stdout) : [];
    const changedFiles = [...new Set([...trackedFiles, ...untrackedFiles])].sort();

    return {
      isGitRepo: true,
      hasHead: true,
      baseRef: null,
      changedFiles,
      untrackedFiles,
      diffText: diffRes.ok ? diffRes.stdout : '',
      warnings,
      error: null,
    };
  }

  const stagedNames = runGit(projectRoot, ['diff', '--cached', '--name-only', '-z', '--diff-filter=ACMRTUXB', '--']);
  const unstagedNames = runGit(projectRoot, ['diff', '--name-only', '-z', '--diff-filter=ACMRTUXB', '--']);
  const stagedDiff = runGit(projectRoot, ['diff', '--cached', '--']);
  const unstagedDiff = runGit(projectRoot, ['diff', '--']);

  const changedFiles = [
    ...new Set([
      ...(stagedNames.ok ? splitNullLines(stagedNames.stdout) : []),
      ...(unstagedNames.ok ? splitNullLines(unstagedNames.stdout) : []),
      ...untrackedFiles,
    ]),
  ].sort();

  const diffText = [stagedDiff.ok ? stagedDiff.stdout : '', unstagedDiff.ok ? unstagedDiff.stdout : '']
    .filter(Boolean)
    .join('\n');

  return {
    isGitRepo: true,
    hasHead: false,
    baseRef: null,
    changedFiles,
    untrackedFiles,
    diffText,
    warnings,
    error: null,
  };
}

export function inspectUntrackedAntiSlopStructured(projectRoot, untrackedFiles = []) {
  const diagnostics = [];
  for (const relFile of untrackedFiles) {
    const isProd = isInspectableCodePath(relFile);
    const isTest = !isProd && isTestFilePath(relFile);
    if (!isProd && !isTest) continue;
    const fullPath = path.join(projectRoot, relFile);
    if (!fs.existsSync(fullPath)) continue;
    let content;
    try {
      content = fs.readFileSync(fullPath, 'utf8');
    } catch {
      continue;
    }
    if (isProd) {
      const match = content.match(TYPE_EVASION_REGEX);
      if (match) {
        diagnostics.push(
          createDiagnostic(
            'SLOP-001',
            `anti-slop: type evasion "${match[0]}" detected in ${relFile}. Chained casts through unknown/any violate type safety invariants.`,
            { file: relFile },
          ),
        );
      }
      continue;
    }
    const lines = content.split(/\r?\n/);
    for (let i = 0; i < lines.length; i += 1) {
      const code = stripStringsAndComments(lines[i]);
      const skipMatch = code.match(TEST_SKIP_OR_ONLY_REGEX);
      if (skipMatch) {
        diagnostics.push(
          createDiagnostic(
            'SLOP-004',
            `anti-slop: test skip/focus directive "${skipMatch[0].trim()}" introduced in ${relFile}.`,
            { file: relFile, line: i + 1 },
          ),
        );
      }
    }
  }
  return diagnostics;
}

export function inspectUntrackedAntiSlop(projectRoot, untrackedFiles = []) {
  return inspectUntrackedAntiSlopStructured(projectRoot, untrackedFiles).map((d) => `[${d.code}] ${d.message}`);
}

export function resolveTasklessSteps(steps, projectRoot, scripts = {}) {
  const hasBacklogTasks = fs.existsSync(path.join(projectRoot, 'backlog', 'tasks'));

  return steps.map((step) => {
    if (step.id === 'validate' && !step.available) {
      return { ...step, optional: true };
    }

    if (step.id === 'test') {
      const isNpmPlaceholder = typeof scripts.test === 'string' && /Error:\s*no test specified/i.test(scripts.test);
      if (!step.available || isNpmPlaceholder) {
        return {
          ...step,
          available: false,
          optional: true,
          runner: isNpmPlaceholder
            ? () => ({ state: 'skipped', detail: 'npm default test placeholder; no real test script configured' })
            : undefined,
        };
      }
    }

    if (step.id === 'spec' && !hasBacklogTasks) {
      return {
        ...step,
        available: false,
        optional: true,
        runner: () => ({ state: 'skipped', detail: 'standalone mode (no backlog/tasks directory)' }),
      };
    }

    return step;
  });
}

export async function runDiffGate(argv = [], { projectRoot, resolvePyramid }) {
  const format = getOutputFormat(argv);
  const isMachine = format === 'json' || format === 'sarif';

  if (!isMachine) printHeader('QA Gate · diff (standalone)');

  let timeoutMs;
  try {
    timeoutMs = resolveStepTimeoutMs(argv, projectRoot);
  } catch (err) {
    if (isMachine) {
      console.log(JSON.stringify({ ok: false, error: err.message }, null, 2));
    } else {
      console.log(`  ${c.red('✖')} ${err.message}\n`);
    }
    return 2;
  }

  const baseRef = getBaseRef(argv);
  const isFast = argv.includes('--fast');
  const allowUnverified = argv.includes('--allow-unverified');
  const runPyramid = !argv.includes('--no-run') && !isFast;
  const isStrict = argv.includes('--strict');
  const isForced = argv.includes('--force');

  const diffCtx = collectDiffContext(projectRoot, { baseRef });
  if (diffCtx.error) {
    if (isMachine) {
      console.log(JSON.stringify({ ok: false, error: diffCtx.error }, null, 2));
    } else {
      console.log(`  ${c.red('✖')} ${diffCtx.error}\n`);
    }
    return 2;
  }

  const scopeLabel = !diffCtx.isGitRepo
    ? 'Directory scan (non-git)'
    : diffCtx.baseRef
      ? `Git diff vs ${diffCtx.baseRef}`
      : diffCtx.hasHead
        ? 'Working tree vs HEAD'
        : 'Staged & untracked (unborn HEAD)';

  if (!isMachine) {
    console.log(`  ${c.dim('➜')} Root:    ${projectRoot}`);
    console.log(`    Scope:   ${scopeLabel}`);
    console.log(`    Changed: ${diffCtx.changedFiles.length} file(s)\n`);

    if (diffCtx.changedFiles.length > 0) {
      const preview = diffCtx.changedFiles.slice(0, 15);
      for (const file of preview) {
        console.log(`    ${c.dim('•')} ${file}`);
      }
      if (diffCtx.changedFiles.length > preview.length) {
        console.log(`    ${c.dim(`... and ${diffCtx.changedFiles.length - preview.length} more`)}`);
      }
      console.log('');
    }
  }

  const diffDiagnostics = inspectDiffStructured(diffCtx.diffText);
  const untrackedDiagnostics = inspectUntrackedAntiSlopStructured(projectRoot, diffCtx.untrackedFiles);
  const diagnostics = [...diffDiagnostics, ...untrackedDiagnostics];
  const failures = diagnostics.map((d) => `[${d.code}] ${d.message}`);

  const health = await checkStructuralHealth(projectRoot, {
    force: isForced,
    strict: isStrict,
    baseRef,
  });
  failures.push(...health.failures);
  diagnostics.push(...(health.diagnostics || []));

  const warnings = [...diffCtx.warnings, ...health.warnings];

  if (fs.existsSync(path.join(projectRoot, 'backlog', 'tasks'))) {
    const releaseIntegrity = inspectBacklogReleaseIntegrity(projectRoot, {
      changedFiles: diffCtx.changedFiles,
      strict: isStrict,
    });
    failures.push(...releaseIntegrity.failures);
    for (const msg of releaseIntegrity.failures) {
      diagnostics.push(createDiagnostic('GATE-005', msg.replace(/^\[GATE-\d+\]\s*/, '')));
    }
    warnings.push(...releaseIntegrity.warnings);
  }

  if (!isMachine) {
    console.log(`  ${c.bold('Diff & structural inspection:')}`);
    for (const w of warnings) {
      console.log(`    ${c.yellow('▲')} ${w}`);
    }
    if (failures.length) {
      for (const failure of failures) console.log(`    ${c.red('✖')} ${failure}`);
    } else {
      console.log(`    ${c.green('✔')} diff anti-slop and structural health checks passed`);
    }
    console.log('');
  }

  let pyramidFailed = false;
  let pyramidRan = 0;
  let pyramidOutcomes = [];

  if (runPyramid) {
    const presetIdx = argv.indexOf('--preset');
    const preset = presetIdx !== -1 && argv[presetIdx + 1] ? argv[presetIdx + 1] : undefined;
    const baseSteps = resolvePyramid(projectRoot, {
      autonomous: true,
      strict: isStrict,
      preset,
    });
    const steps = resolveTasklessSteps(baseSteps, projectRoot, readScripts(projectRoot));

    if (!isMachine) console.log(`  ${c.bold('Verification pyramid:')}`);
    const execResult = executePyramid(steps, projectRoot, { timeout: timeoutMs });
    pyramidFailed = execResult.pyramidFailed;
    pyramidRan = execResult.pyramidRan;
    pyramidOutcomes = execResult.outcomes.map(({ step, outcome }) => ({
      id: step.id,
      label: step.label,
      state: outcome.state,
      detail: outcome.detail || null,
    }));
    for (const { step, outcome } of execResult.outcomes) {
      if (outcome.state === 'failed') {
        diagnostics.push(createDiagnostic('GATE-010', `${step.label}: ${outcome.detail}`));
      }
      if (!isMachine) {
        if (outcome.state === 'skipped') {
          console.log(`    ${c.dim('•')} ${step.label}: SKIPPED (${outcome.detail})`);
        } else if (outcome.state === 'passed') {
          console.log(`    ${c.green('✔')} ${step.label}`);
        } else {
          console.log(`    ${c.red('✖')} ${step.label}: ${outcome.detail}`);
        }
      }
    }
    if (!pyramidRan && !isMachine) console.log(`    ${c.dim('•')} nothing to run: no verification steps were applicable.`);
    if (!isMachine) console.log('');
  }

  const nothingVerified = runPyramid && pyramidRan === 0;
  const codeStepsRan = pyramidOutcomes.some(
    (o) => (o.id === 'validate' || o.id === 'test' || o.id === 'build') && o.state === 'passed',
  );
  const unverifiedCode = runPyramid && failures.length === 0 && !pyramidFailed && !nothingVerified && !codeStepsRan;
  const failUnverified = unverifiedCode && (isStrict || !allowUnverified);
  if (nothingVerified) {
    diagnostics.push(createDiagnostic('GATE-010', 'No verification step could run, so verification cannot pass.'));
  } else if (failUnverified) {
    diagnostics.push(
      createDiagnostic(
        'GATE-010',
        'Verification incomplete: no typecheck, test, or build script ran (static checks only).',
      ),
    );
  }
  const ok = failures.length === 0 && !pyramidFailed && !nothingVerified && !failUnverified;
  const exitCode = ok ? (runPyramid || isFast ? 0 : 2) : 1;

  if (format === 'sarif') {
    console.log(JSON.stringify(toSarifLog('@gripm/playbook verify', diagnostics), null, 2));
    return exitCode;
  }

  if (format === 'json') {
    console.log(JSON.stringify({
      mode: isFast ? 'fast' : 'diff',
      ok: exitCode === 0,
      verified: exitCode === 0 && !unverifiedCode && !isFast,
      exitCode,
      root: projectRoot,
      scope: scopeLabel,
      changedFiles: diffCtx.changedFiles,
      diagnostics,
      warnings,
      pyramid: pyramidOutcomes,
    }, null, 2));
    return exitCode;
  }

  if (ok && isFast) {
    console.log(`  ${c.green('✔')} FAST DIFF CHECK PASSED - static diff and structural checks are clean.\n`);
    return 0;
  }

  if (ok && !runPyramid) {
    console.log(`  ${c.yellow('▲')} DIFF INSPECTION PASSED - standalone checks passed.`);
    console.log(`    ${c.dim('NOT a full verification: the pyramid did not run. Re-run without --no-run.')}\n`);
    return 2;
  }

  if (unverifiedCode) {
    const icon = failUnverified ? c.red('✖') : c.yellow('▲');
    console.log(`  ${icon} VERIFY UNVERIFIED - static diff/LOC/UX checks passed, but no typecheck, test, or build script ran.`);
    console.log(`    ${c.dim('Add a "test" or "typecheck" script to package.json (or use --fast for static-only checks, or --allow-unverified).')}\n`);
    return failUnverified ? 1 : 0;
  }

  if (ok) {
    console.log(`  ${c.green('✔')} VERIFY PASSED - diff and verification pyramid are green (standalone mode).\n`);
    return 0;
  }

  console.log(`  ${c.red('✖')} VERIFY FAILED - standalone verification did not pass.`);
  if (nothingVerified) {
    console.log(`    ${c.dim('No verification step could run, so verification cannot pass.')}`);
  }
  console.log('');
  return 1;
}
