#!/usr/bin/env node

/**
 * scripts/gate-qa.mjs
 *
 * Executable QA gate (PLAY-015 & anti-self-certification). Replaces prose-only
 * certification with a mechanical gate that must return exit code 0 before an
 * item may be promoted from `review` to `ready`.
 *
 * Exit codes: 0 gate passed · 1 gate failed · 2 fatal (bad usage / inspection)
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { isDirectEntrypoint } from './lib/cli-router.mjs';
import { readFrontmatter, readACs, mutateTaskFrontmatter } from './lib/frontmatter.mjs';
import { c, printHeader } from './lib/terminal.mjs';
import { resolvePyramidSteps, executePyramid, readScripts, resolveProjectRoot, getExplicitRoot, resolveStepTimeoutMs } from './lib/pyramid.mjs';
import { checkStructuralHealth } from './lib/anti-slop.mjs';
import { runDiffGate } from './lib/diff-verify.mjs';
import {
  loadTasks as loadTasksFromDir,
  resolveTaskPath as resolveTaskPathFromDir,
  inspectTask,
  classifyCollisions,
  resolveActor,
  isSameActor,
  syncConsolidatedBacklog,
} from './lib/task-inspection.mjs';

const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));

const ROOT = resolveProjectRoot();
const TASKS_DIR = path.join(ROOT, 'backlog', 'tasks');

export { resolveProjectRoot, getExplicitRoot, readFrontmatter, readACs, mutateTaskFrontmatter, inspectTask, classifyCollisions, resolveActor, isSameActor, syncConsolidatedBacklog };

export function loadTasks(tasksDir, options) {
  return loadTasksFromDir(tasksDir || path.join(resolveProjectRoot(), 'backlog', 'tasks'), options);
}

export function resolveTaskPath(target, tasksDir) {
  return resolveTaskPathFromDir(target, tasksDir || path.join(resolveProjectRoot(null, target), 'backlog', 'tasks'));
}

/**
 * The verification steps the gate can execute.
 * Kept literal in gate-qa.mjs so scripts/validate-repo.mjs can verify parity.
 */
const PYRAMID_STEPS = [
  { id: 'validate', label: 'Repo consistency / typecheck', script: 'validate', fallbackScripts: ['typecheck'], blocking: true },
  { id: 'test', label: 'Headless tests', script: 'test', blocking: true },
  { id: 'spec', label: 'Spec ↔ backlog consistency', script: 'gate:review', blocking: true },
  { id: 'loc', label: 'File budget & modularity (< 1000 LOC)', script: 'check:loc', fallbackScripts: ['check-loc'], blocking: false, optional: true },
  { id: 'audit:ux', label: 'Static UX audit', script: 'audit:ux:strict', blocking: true },
  { id: 'build', label: 'Production build', script: 'build', blocking: false, optional: true },
];

export function resolvePyramid(root = resolveProjectRoot(), options = {}) {
  const isInNodeModules = SCRIPT_DIR.split(path.sep).includes('node_modules');
  const scripts = readScripts(root);
  const delegatesToPlaybook = (scriptName) => {
    const cmd = scripts[scriptName];
    return typeof cmd === 'string' && /\bplaybook\s+(audit|audit-ux|review|loc|check-loc)\b/.test(cmd);
  };
  const isStrict = Boolean(options.strict || (process.argv && process.argv.includes('--strict')));

  const isAutonomous =
    options.autonomous ||
    (process.argv && process.argv.includes('--autonomous')) ||
    isInNodeModules ||
    delegatesToPlaybook('audit:ux:strict') ||
    delegatesToPlaybook('gate:review') ||
    delegatesToPlaybook('check:loc');

  const steps = resolvePyramidSteps(root, PYRAMID_STEPS);
  for (const step of steps) {
    if (step.id === 'loc' && isStrict) {
      step.blocking = true;
      if (scripts['check:loc:strict']) step.script = 'check:loc:strict';
    }
    if (isAutonomous) {
      if ((!step.available || delegatesToPlaybook('check:loc')) && step.id === 'loc') {
        const locScript = path.resolve(SCRIPT_DIR, 'check-loc.mjs');
        if (fs.existsSync(locScript)) {
          step.available = true;
          step.runner = (r, opts = {}) => {
            const res = spawnSync(process.execPath, isStrict ? [locScript, '--strict'] : [locScript], { cwd: r, encoding: 'utf8', timeout: opts.timeout });
            if (res.error) {
              const isTimeout = res.error.code === 'ETIMEDOUT' || /timed? ?out/i.test(res.error.message);
              return { state: 'failed', detail: isTimeout ? `step timed out after ${Math.round((opts.timeout || 0) / 1000)}s (anti-hanging guardrail)` : res.error.message };
            }
            if (res.status === 0) return { state: 'passed', detail: isStrict ? 'strict modularity passed (< 1000 LOC)' : 'file budget checked' };
            const tail = `${res.stdout || ''}${res.stderr || ''}`.trim().split('\n').slice(-4).join('\n      ');
            return { state: 'failed', detail: `file budget failed (exit code ${res.status})${tail ? `\n      ${tail}` : ''}` };
          };
        }
      }
      if ((!step.available || delegatesToPlaybook('audit:ux:strict')) && step.id === 'audit:ux') {
        const auditScript = path.resolve(SCRIPT_DIR, 'audit-ux-code.cjs');
        step.available = true;
        step.runner = (r, opts = {}) => {
          const presetArg = [];
          const argvPresetIdx = process.argv ? process.argv.indexOf('--preset') : -1;
          if (argvPresetIdx !== -1 && process.argv[argvPresetIdx + 1]) {
            presetArg.push('--preset', process.argv[argvPresetIdx + 1]);
          } else if (options.preset) {
            presetArg.push('--preset', options.preset);
          }
          const res = spawnSync(process.execPath, [auditScript, '--strict', '--quiet', ...presetArg], { cwd: r, encoding: 'utf8', timeout: opts.timeout, env: { ...process.env, AUDIT_UX_ROOT: r } });
          if (res.error) {
            const isTimeout = res.error.code === 'ETIMEDOUT' || /timed? ?out/i.test(res.error.message);
            return { state: 'failed', detail: isTimeout ? `step timed out after ${Math.round((opts.timeout || 0) / 1000)}s (anti-hanging guardrail)` : res.error.message };
          }
          if (res.status === 0) return { state: 'passed', detail: 'packaged audit-ux --strict passed' };
          const tail = `${res.stdout || ''}${res.stderr || ''}`.trim().split('\n').slice(-4).join('\n      ');
          return { state: 'failed', detail: `audit-ux failed (exit code ${res.status})${tail ? `\n      ${tail}` : ''}` };
        };
      }
      if ((!step.available || delegatesToPlaybook('gate:review')) && step.id === 'spec') {
        step.available = true;
        step.runner = (r, opts = {}) => {
          if (!fs.existsSync(path.join(r, 'backlog', 'tasks'))) return { state: 'passed', detail: 'no backlog/tasks directory' };
          const reviewScript = path.resolve(SCRIPT_DIR, 'gate-review-items.mjs');
          const timeoutArgs = opts.timeout ? ['--timeout', String(opts.timeout / 1000)] : [];
          const res = spawnSync(process.execPath, [reviewScript, ...timeoutArgs], { cwd: r, encoding: 'utf8', timeout: opts.timeout, env: { ...process.env, GRIPM_ROOT: r } });
          if (res.error) {
            const isTimeout = res.error.code === 'ETIMEDOUT' || /timed? ?out/i.test(res.error.message);
            return { state: 'failed', detail: isTimeout ? `step timed out after ${Math.round((opts.timeout || 0) / 1000)}s (anti-hanging guardrail)` : res.error.message };
          }
          if (res.status === 0) return { state: 'passed', detail: 'packaged review check passed' };
          const tail = `${res.stdout || ''}${res.stderr || ''}`.trim().split('\n').slice(-4).join('\n      ');
          return { state: 'failed', detail: `spec review check failed (exit code ${res.status})${tail ? `\n      ${tail}` : ''}` };
        };
      }
    }
  }
  return steps;
}

function getPositionalTarget(argv) {
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--by' || arg === '--as' || arg === '--to' || arg === '--root' || arg === '--cwd' || arg === '--base' || arg === '--timeout' || arg === '--preset') {
      i += 1;
      continue;
    }
    if (!arg.startsWith('--')) return arg;
  }
  return null;
}

function printGateUsage() {
  printHeader('QA Gate');
  console.log('usage: node scripts/gate-qa.mjs <TASK-ID | path/to/task.md> [--no-run] [--by <provider:id> | --by=<provider:id>] [--timeout <seconds>]');
  console.log('       node scripts/gate-qa.mjs --diff [--base <ref>] [--no-run] [--strict] [--timeout <seconds>]\n');
  console.log('  default     runs the pyramid and certifies (exit 0 = may promote)');
  console.log('  --diff      taskless standalone diff & pyramid verification (no TASK-ID required)');
  console.log('  --base      compare git diff and structural delta (LOC + suppressions) against <ref>');
  console.log('  --no-run    inspection only, exits 2: never certifies');
  console.log('  --timeout   per-step timeout in seconds (overrides PLAYBOOK_TIMEOUT and config; default 120)\n');
}

export async function diffMain(argv = []) {
  if (argv.includes('--help') || argv.includes('-h')) {
    printGateUsage();
    process.exit(0);
  }
  const explicitRoot = getExplicitRoot(argv);
  const projectRoot = resolveProjectRoot(explicitRoot, null);
  const code = await runDiffGate(argv, { projectRoot, resolvePyramid });
  process.exit(code);
}

export function unblockMain(argv) {
  let target = null, targetStatus = 'doing';
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--to' && argv[i + 1]) targetStatus = argv[++i];
    else if (argv[i] === '--root' || argv[i] === '--cwd') i += 1;
    else if (!argv[i].startsWith('--') && !target) target = argv[i];
  }
  if (!target || !['doing', 'draft'].includes(targetStatus)) {
    printHeader('QA Gate · unblock');
    console.log('usage: node scripts/gate-qa.mjs unblock <TASK-ID | path/to/task.md> [--to doing|draft]\n');
    process.exit(2);
  }

  printHeader('QA Gate · unblock (T_unblock)');
  const explicitRoot = getExplicitRoot(argv);
  const projectRoot = resolveProjectRoot(explicitRoot, target);
  let timeoutMs;
  try {
    timeoutMs = resolveStepTimeoutMs(argv, projectRoot);
  } catch (err) {
    console.log(`  ${c.red('✖')} ${err.message}\n`);
    process.exit(2);
  }
  const tasksDir = path.join(projectRoot, 'backlog', 'tasks');
  const taskPath = resolveTaskPath(target, tasksDir);
  if (!taskPath) {
    console.log(`  ${c.red('✖')} no task found for "${target}" in backlog/tasks/\n`);
    process.exit(1);
  }

  const content = fs.readFileSync(taskPath, 'utf8');
  const frontmatter = readFrontmatter(content);
  console.log(`  ${c.dim('➜')} Task:    ${path.relative(projectRoot, taskPath)}\n    ID:      ${c.bold(frontmatter?.id ?? '(unreadable)')}\n    Status:  ${frontmatter?.status ?? '(missing)'}\n`);

  if (frontmatter?.status !== 'blocked') {
    console.log(`  ${c.dim('ℹ')} this item is "${frontmatter?.status ?? '(missing)'}", not "blocked"; T_unblock does not apply.\n`);
    process.exit(0);
  }

  const { tasks, collisions, warnings: colWarnings = [] } = loadTasks(tasksDir, { targetFrontmatter: frontmatter, projectRoot, strict: argv.includes('--strict'), scoped: true });
  for (const w of colWarnings) console.log(`    ${c.yellow('▲')} ${w}`);
  const blockers = inspectTask({ content, frontmatter }, tasks).filter((f) => f.startsWith('unblock refused'));
  for (const collision of collisions) blockers.push(`task id "${collision.id}" is declared by two files: ${collision.files.join(' and ')}`);
  if (blockers.length) {
    console.log(`  ${c.bold('T_unblock guard:')}`);
    for (const blocker of blockers) console.log(`    ${c.red('✖')} ${blocker}`);
    console.log(`\n  ${c.red('✖')} UNBLOCK REFUSED - this item must stay blocked.\n`);
    process.exit(1);
  }

  const updated = mutateTaskFrontmatter(content, { status: targetStatus, remove: ['blocked_reason'] });
  fs.writeFileSync(taskPath, updated, 'utf8');
  syncConsolidatedBacklog(projectRoot);
  console.log(`  ${c.bold('T_unblock guard:')}\n    ${c.green('✔')} every dependency is done or unlinked\n\n  ${c.green('✔')} UNBLOCK ALLOWED - ${frontmatter.id} moved blocked → ${targetStatus}.\n`);
  process.exit(0);
}

export function startMain(argv) {
  const target = getPositionalTarget(argv);
  const claimedBy = resolveActor(argv);

  if (!target) {
    printHeader('QA Gate · start (T0)');
    console.log('usage: node scripts/gate-qa.mjs start <TASK-ID | path/to/task.md> [--by <provider:id>]\n');
    process.exit(2);
  }

  printHeader('QA Gate · start (T0: draft → doing)');
  const explicitRoot = getExplicitRoot(argv);
  const projectRoot = resolveProjectRoot(explicitRoot, target);
  let timeoutMs;
  try {
    timeoutMs = resolveStepTimeoutMs(argv, projectRoot);
  } catch (err) {
    console.log(`  ${c.red('✖')} ${err.message}\n`);
    process.exit(2);
  }
  const tasksDir = path.join(projectRoot, 'backlog', 'tasks');
  const taskPath = resolveTaskPath(target, tasksDir);
  if (!taskPath) {
    console.log(`  ${c.red('✖')} no task found for "${target}" in backlog/tasks/\n`);
    process.exit(1);
  }

  const content = fs.readFileSync(taskPath, 'utf8');
  const frontmatter = readFrontmatter(content);
  const { tasks, collisions, warnings: colWarnings = [] } = loadTasks(tasksDir, { targetFrontmatter: frontmatter, projectRoot, strict: argv.includes('--strict'), scoped: true });
  const failures = [];

  if (!frontmatter || !frontmatter.id || !frontmatter.id.trim()) {
    failures.push('the frontmatter declares no valid "id"');
  }
  if (frontmatter?.status !== 'draft') {
    failures.push(`status is "${frontmatter?.status ?? '(missing)'}" but T0 only starts items in "draft"`);
  }
  const acs = readACs(content);
  if (!acs || acs.length === 0) {
    failures.push('Gate R1 failed: task has no acceptance criteria in <!-- AC:BEGIN --> / <!-- AC:END -->');
  }
  for (const dep of frontmatter?.dependencies || []) {
    const resolved = tasks.get(dep);
    if (!resolved) failures.push(`dependency "${dep}" does not exist in backlog/tasks/`);
    else if (resolved.frontmatter.status !== 'done' && resolved.frontmatter.status !== 'ready') {
      failures.push(`dependency "${dep}" is "${resolved.frontmatter.status ?? '(missing)'}" (${resolved.file}) but must be "ready" or "done"`);
    }
  }
  for (const w of colWarnings) console.log(`    ${c.yellow('▲')} ${w}`);
  collisions.forEach((col) => failures.push(`task id "${col.id}" is declared by two files: ${col.files.join(' and ')}`));

  if (failures.length) {
    for (const f of failures) console.log(`    ${c.red('✖')} ${f}`);
    console.log(`\n  ${c.red('✖')} START REFUSED - ${frontmatter?.id ?? target} remains in "${frontmatter?.status ?? '(missing)'}".\n`);
    process.exit(1);
  }

  const set = claimedBy ? { claimed_by: claimedBy } : {};
  fs.writeFileSync(taskPath, mutateTaskFrontmatter(content, { status: 'doing', set }), 'utf8');
  syncConsolidatedBacklog(projectRoot);
  console.log(`  ${c.green('✔')} START ALLOWED - ${frontmatter.id} moved draft → doing.\n`);
  process.exit(0);
}

export async function submitMain(argv) {
  const target = getPositionalTarget(argv);
  if (!target) {
    printHeader('QA Gate · submit (T1)');
    console.log('usage: node scripts/gate-qa.mjs submit <TASK-ID | path/to/task.md>\n');
    process.exit(2);
  }

  printHeader('QA Gate · submit (T1: doing → review)');
  const explicitRoot = getExplicitRoot(argv);
  const projectRoot = resolveProjectRoot(explicitRoot, target);
  let timeoutMs;
  try {
    timeoutMs = resolveStepTimeoutMs(argv, projectRoot);
  } catch (err) {
    console.log(`  ${c.red('✖')} ${err.message}\n`);
    process.exit(2);
  }
  const tasksDir = path.join(projectRoot, 'backlog', 'tasks');
  const taskPath = resolveTaskPath(target, tasksDir);
  if (!taskPath) {
    console.log(`  ${c.red('✖')} no task found for "${target}" in backlog/tasks/\n`);
    process.exit(1);
  }

  const content = fs.readFileSync(taskPath, 'utf8');
  const frontmatter = readFrontmatter(content);
  const { tasks, collisions, warnings: colWarnings = [] } = loadTasks(tasksDir, { targetFrontmatter: frontmatter, projectRoot, strict: argv.includes('--strict'), scoped: true });
  const failures = inspectTask({ content, frontmatter: { ...frontmatter, status: 'review' } }, tasks, { projectRoot });
  if (frontmatter?.status !== 'doing') {
    failures.unshift(`status is "${frontmatter?.status ?? '(missing)'}" but T1 only submits items in "doing"`);
  }
  for (const w of colWarnings) console.log(`    ${c.yellow('▲')} ${w}`);
  collisions.forEach((col) => failures.push(`task id "${col.id}" is declared by two files: ${col.files.join(' and ')}`));

  const isForced = argv.includes('--force');
  const health = await checkStructuralHealth(projectRoot, {
    force: isForced,
    strict: argv.includes('--strict'),
  });
  failures.push(...health.failures);

  for (const w of health.warnings) {
    console.log(`    ${c.yellow('▲')} ${w}`);
  }

  if (failures.length) {
    for (const f of failures) console.log(`    ${c.red('✖')} ${f}`);
    console.log(`\n  ${c.red('✖')} SUBMIT REFUSED - ${frontmatter?.id ?? target} remains in "${frontmatter?.status ?? '(missing)'}".\n`);
    process.exit(1);
  }

  fs.writeFileSync(taskPath, mutateTaskFrontmatter(content, { status: 'review' }), 'utf8');
  syncConsolidatedBacklog(projectRoot);
  console.log(`  ${c.green('✔')} SUBMIT ALLOWED - ${frontmatter.id} moved doing → review.\n`);
  process.exit(0);
}

export async function main(argv) {
  if (argv.includes('--help') || argv.includes('-h')) {
    printGateUsage();
    process.exit(0);
  }
  if (argv.includes('--diff')) {
    return await diffMain(argv);
  }

  const target = getPositionalTarget(argv);
  if (!target) {
    printGateUsage();
    process.exit(2);
  }

  const runPyramid = !argv.includes('--no-run');
  const hasExplicitActor = argv.some((a) => a === '--by' || a === '--as' || a.startsWith('--by=') || a.startsWith('--as='));
  const certifier = runPyramid || hasExplicitActor ? resolveActor(argv) : undefined;

  printHeader('QA Gate');

  const explicitRoot = getExplicitRoot(argv);
  const projectRoot = resolveProjectRoot(explicitRoot, target);
  let timeoutMs;
  try {
    timeoutMs = resolveStepTimeoutMs(argv, projectRoot);
  } catch (err) {
    console.log(`  ${c.red('✖')} ${err.message}\n`);
    process.exit(2);
  }
  const tasksDir = path.join(projectRoot, 'backlog', 'tasks');
  const taskPath = resolveTaskPath(target, tasksDir);
  if (!taskPath) {
    console.log(`  ${c.red('✖')} no task found for "${target}" in backlog/tasks/\n`);
    process.exit(1);
  }

  const content = fs.readFileSync(taskPath, 'utf8');
  const frontmatter = readFrontmatter(content);
  console.log(`  ${c.dim('➜')} Task:    ${path.relative(projectRoot, taskPath)}\n    ID:      ${c.bold(frontmatter?.id ?? '(unreadable)')}\n    Status:  ${frontmatter?.status ?? '(missing)'}\n`);

  const { tasks, collisions, warnings: colWarnings = [] } = loadTasks(tasksDir, { targetFrontmatter: frontmatter, projectRoot, strict: argv.includes('--strict'), scoped: true });
  const failures = inspectTask({ content, frontmatter }, tasks, { certifier, projectRoot });

  for (const collision of collisions) {
    failures.push(`task id "${collision.id}" is declared by two files: ${collision.files.join(' and ')}. Task identity must be unique`);
  }

  const isForced = argv.includes('--force');
  const health = await checkStructuralHealth(projectRoot, { force: isForced, strict: argv.includes('--strict') });
  failures.push(...health.failures);

  console.log(`  ${c.bold('Task inspection:')}`);
  for (const w of [...colWarnings, ...health.warnings]) {
    console.log(`    ${c.yellow('▲')} ${w}`);
  }
  if (failures.length) {
    for (const failure of failures) console.log(`    ${c.red('✖')} ${failure}`);
  } else {
    console.log(`    ${c.green('✔')} acceptance criteria complete, status and dependencies are valid`);
  }
  console.log('');

  let pyramidFailed = false;
  let pyramidRan = 0;

  if (runPyramid) {
    const workRoot = projectRoot;
    const steps = resolvePyramid(workRoot, {
      autonomous: argv.includes('--autonomous'),
      strict: argv.includes('--strict'),
    });
    console.log(`  ${c.bold('Verification pyramid:')}`);
    const execResult = executePyramid(steps, workRoot, { timeout: timeoutMs });
    pyramidFailed = execResult.pyramidFailed;
    pyramidRan = execResult.pyramidRan;
    for (const { step, outcome } of execResult.outcomes) {
      if (outcome.state === 'skipped') {
        console.log(`    ${c.dim('•')} ${step.label}: SKIPPED (${outcome.detail})`);
      } else if (outcome.state === 'passed') {
        console.log(`    ${c.green('✔')} ${step.label}`);
      } else {
        console.log(`    ${c.red('✖')} ${step.label}: ${outcome.detail}`);
      }
    }
    if (!pyramidRan) console.log(`    ${c.dim('•')} nothing to run: the project defines no verification scripts.`);
    console.log('');
  }

  const nothingVerified = runPyramid && pyramidRan === 0;
  const ok = failures.length === 0 && !pyramidFailed && !nothingVerified;

  if (ok && !runPyramid) {
    console.log(`  ${c.yellow('▲')} TASK INSPECTION PASSED - ${frontmatter.id} satisfies the task checks.`);
    console.log(`    ${c.dim('NOT a certification: the pyramid did not run. Re-run without --no-run.')}\n`);
    process.exit(2);
  }

  if (ok) {
    fs.writeFileSync(taskPath, mutateTaskFrontmatter(content, { status: 'ready' }), 'utf8');
    syncConsolidatedBacklog(projectRoot);
    console.log(`  ${c.green('✔')} GATE PASSED - ${frontmatter.id} promoted review → ready (may be promoted).\n`);
    process.exit(0);
  }

  console.log(`  ${c.red('✖')} GATE FAILED - promotion to "ready" has no effect.`);
  if (nothingVerified) {
    console.log(`    ${c.dim('No verification step could run, so the gate cannot certify anything.')}`);
  }
  console.log('');
  process.exit(1);
}

const invokedDirectly = isDirectEntrypoint(process.argv[1], import.meta.url);
if (invokedDirectly) {
  const args = process.argv.slice(2);
  if (args[0] === 'unblock') unblockMain(args.slice(1));
  else if (args[0] === 'start') startMain(args.slice(1));
  else if (args[0] === 'submit') await submitMain(args.slice(1));
  else if (args[0] === 'diff') await diffMain(args.slice(1));
  else await main(args);
}
