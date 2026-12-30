#!/usr/bin/env node

/**
 * scripts/release-audit.mjs
 *
 * Mechanical post-deploy & release-integrity auditor for @gripm/playbook.
 * Proves Production ⊆ done, Anti-State-Lie, version parity, and editorial hygiene.
 *
 * Usage:
 *   playbook release audit [options]
 *   node scripts/release-audit.mjs [--repo <dir>] [--tag <vX.Y.Z>] [--base <branch>] [--source <path>] [--strict] [--json]
 *
 * Checks:
 *   REL-001  Version parity across package.json, latest git tag, and canonical release notes source
 *   REL-002  Anti-State-Lie: status: done task missing releasedAt
 *   REL-003  Production ⊆ done drift: task in ready/doing/review already shipped in tagged commits (ERROR)
 *            or ready task predating latest tag (WARNING, ERROR under --strict)
 *   REL-004  Anti-Em-Dash: unicode em-dash/en-dash in latest release title or notes
 *   REL-005  Internal tracking IDs in public release title (ERROR)
 *   REL-006  Internal tracking IDs in release notes body (WARNING, ERROR under --strict)
 *
 * Exit codes: 0 pass · 1 audit failed · 2 fatal usage error
 */

import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { isDirectEntrypoint } from './lib/cli-router.mjs';
import { readFrontmatter } from './lib/frontmatter.mjs';
import { c } from './lib/terminal.mjs';
import {
  compareSemver,
  normalizeVersion,
  readReleaseConfig,
  resolveCanonicalNotesSource,
  validateReleaseNotesEditorial,
} from './lib/release-config.mjs';
import { extractRawReleaseSection, getPackageVersion } from './extract-release-notes.mjs';

const __filename = fileURLToPath(import.meta.url);
const SEMVER_TAG_RE = /^v?(\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?)$/;

function runGit(repoDir, args) {
  try {
    return execFileSync('git', ['-C', repoDir, ...args], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
    }).trim();
  } catch {
    return null;
  }
}

/**
 * Detects the current git branch name (or null if detached / not a git repo).
 */
function getCurrentBranch(repoDir) {
  const branch = runGit(repoDir, ['rev-parse', '--abbrev-ref', 'HEAD']);
  return branch && branch !== 'HEAD' ? branch : null;
}

/**
 * Finds the latest semver git tag reachable from baseBranch (or across all tags if baseBranch does not exist).
 */
export function resolveLatestSemverTag(repoDir, { tag = null, baseBranch = 'main' } = {}) {
  if (tag) {
    const commitDate = runGit(repoDir, ['log', '-1', '--format=%cI', tag]);
    if (!commitDate) return null;
    return { tag, version: normalizeVersion(tag), date: commitDate };
  }

  const refExists = runGit(repoDir, ['rev-parse', '--verify', '--quiet', baseBranch]);
  const rawTags = refExists
    ? runGit(repoDir, ['tag', '--merged', baseBranch])
    : runGit(repoDir, ['tag']);

  if (!rawTags) return null;

  const semverTags = rawTags
    .split(/\r?\n/)
    .map((t) => t.trim())
    .filter((t) => SEMVER_TAG_RE.test(t));

  if (!semverTags.length) return null;

  semverTags.sort((a, b) => compareSemver(b, a));
  const latest = semverTags[0];
  const commitDate = runGit(repoDir, ['log', '-1', '--format=%cI', latest]);
  return { tag: latest, version: normalizeVersion(latest), date: commitDate || null };
}

/**
 * Expands task IDs referenced in commit subjects/bodies, including range notations like PLAY-101..106 or DEV-379..382.
 */
export function extractReferencedTaskIds(commitLogText) {
  const ids = new Set();
  if (!commitLogText) return ids;

  // Individual IDs: PLAY-101, DEV-408, TASK-12, etc.
  for (const m of commitLogText.matchAll(/\b([A-Z]{2,10})-(\d+)\b/g)) {
    ids.add(`${m[1]}-${m[2]}`);
  }

  // Range notation: PLAY-101..106 or PLAY-101..PLAY-106
  for (const m of commitLogText.matchAll(/\b([A-Z]{2,10})-(\d+)\.\.(?:[A-Z]{2,10}-)?(\d+)\b/g)) {
    const prefix = m[1];
    const start = Number.parseInt(m[2], 10);
    const end = Number.parseInt(m[3], 10);
    const padLen = m[2].length;
    if (Number.isFinite(start) && Number.isFinite(end) && end >= start && end - start <= 100) {
      for (let n = start; n <= end; n++) {
        ids.add(`${prefix}-${String(n).padStart(padLen, '0')}`);
      }
    }
  }

  return ids;
}

/**
 * Parses a task date string (YYYY-MM-DD or ISO-8601) into epoch ms.
 */
function parseTaskTimestamp(value) {
  if (!value) return null;
  const trimmed = String(value).trim();
  if (!trimmed) return null;
  // Date-only YYYY-MM-DD is treated as start of that UTC day for <= comparison
  const iso = /^\d{4}-\d{2}-\d{2}$/.test(trimmed) ? `${trimmed}T00:00:00.000Z` : trimmed;
  const ms = Date.parse(iso);
  return Number.isNaN(ms) ? null : ms;
}

/**
 * Scans backlog/tasks/*.md and returns parsed task metadata.
 */
function loadBacklogTasks(repoDir) {
  const tasksDir = path.join(repoDir, 'backlog', 'tasks');
  if (!fs.existsSync(tasksDir) || !fs.statSync(tasksDir).isDirectory()) {
    return { exists: false, tasks: [] };
  }

  const tasks = [];
  for (const file of fs.readdirSync(tasksDir).sort()) {
    if (!file.endsWith('.md')) continue;
    const fullPath = path.join(tasksDir, file);
    const content = fs.readFileSync(fullPath, 'utf8');
    const fm = readFrontmatter(content);
    if (!fm) continue;
    tasks.push({
      file: path.relative(repoDir, fullPath),
      id: fm.id || file.split(/\s+/)[0],
      status: (fm.status || '').toLowerCase(),
      releasedAt: fm.releasedat || fm.released_at || '',
      completedAt: fm.completedat || fm.completed_at || '',
      updatedAt: fm.updated_date || fm.updatedat || fm.updated_at || '',
    });
  }
  return { exists: true, tasks };
}

/**
 * Executes the mechanical release audit on a repository.
 */
export function auditRelease({
  repoDir = process.cwd(),
  tag = null,
  baseBranch = null,
  source = null,
  strict = false,
} = {}) {
  const root = path.resolve(repoDir);
  const config = readReleaseConfig(root);
  const resolvedBase = baseBranch || config.baseBranch || 'main';
  const currentBranch = getCurrentBranch(root);

  const findings = [];
  const packageVersion = getPackageVersion(root);
  const latestTag = resolveLatestSemverTag(root, { tag, baseBranch: resolvedBase });

  // Resolve canonical release notes source
  let resolvedSource = null;
  let notesVersion = null;
  try {
    resolvedSource = resolveCanonicalNotesSource(root, {
      customSource: source,
      targetVersion: latestTag?.version || packageVersion || null,
    });
  } catch (err) {
    findings.push({
      code: 'REL-001',
      severity: 'ERROR',
      message: err.message,
    });
  }

  // Extract latest raw section from canonical notes source for version parity + editorial hygiene
  if (resolvedSource) {
    try {
      const rawSection = extractRawReleaseSection(resolvedSource.path, null);
      notesVersion = rawSection.version;

      const editorialFindings = validateReleaseNotesEditorial(rawSection.rawTitle, rawSection.rawNotes, {
        internalIdPattern: config.internalIdPattern,
        strict,
      });
      findings.push(...editorialFindings);
    } catch (err) {
      findings.push({
        code: 'REL-001',
        severity: 'WARNING',
        message: `Could not parse latest release entry in ${path.relative(root, resolvedSource.path)}: ${err.message}`,
      });
    }
  }

  // REL-001: Version parity across package.json, latest git tag, and notesSource
  if (latestTag) {
    if (packageVersion && normalizeVersion(packageVersion) !== latestTag.version) {
      const cmp = compareSemver(packageVersion, latestTag.version);
      const isPrepBranch = currentBranch && currentBranch !== resolvedBase && cmp > 0;
      findings.push({
        code: 'REL-001',
        severity: isPrepBranch && !strict ? 'WARNING' : 'ERROR',
        message: `Version mismatch: package.json is ${packageVersion}, latest tag on ${resolvedBase} is ${latestTag.tag}.`,
      });
    }

    if (notesVersion && notesVersion !== latestTag.version && notesVersion !== normalizeVersion(packageVersion)) {
      findings.push({
        code: 'REL-001',
        severity: 'ERROR',
        message: `Version mismatch: latest entry in ${path.relative(root, resolvedSource.path)} is v${notesVersion}, expected v${latestTag.version}.`,
      });
    }
  } else if (packageVersion && notesVersion && normalizeVersion(packageVersion) !== notesVersion) {
    findings.push({
      code: 'REL-001',
      severity: strict ? 'ERROR' : 'WARNING',
      message: `Version mismatch: package.json is ${packageVersion}, latest release notes entry is v${notesVersion} (no git tags found).`,
    });
  }

  // Tracked Mode checks (backlog/tasks/)
  const backlog = loadBacklogTasks(root);
  if (backlog.exists) {
    const rawTaggedLog = latestTag ? runGit(root, ['log', latestTag.tag, '--format=%s%x1e%b%x1d']) : '';
    const deliveryLog = (rawTaggedLog || '')
      .split('\x1d')
      .filter((rec) => {
        const subject = rec.split('\x1e')[0].trim();
        return subject && !/^(?:docs|chore)\(backlog\)/i.test(subject);
      })
      .join('\n');
    const shippedIds = extractReferencedTaskIds(deliveryLog);
    const tagTimeMs = latestTag?.date ? Date.parse(latestTag.date) : null;

    for (const task of backlog.tasks) {
      // REL-002: Anti-State-Lie (status: done without releasedAt, or non-done declaring releasedAt)
      if (task.status === 'done' && !task.releasedAt) {
        findings.push({
          code: 'REL-002',
          severity: 'ERROR',
          taskId: task.id,
          file: task.file,
          message: `${task.id} has status: done without releasedAt (Anti-State-Lie violation).`,
        });
      } else if (task.status !== 'done' && task.releasedAt) {
        findings.push({
          code: 'REL-002',
          severity: 'ERROR',
          taskId: task.id,
          file: task.file,
          message: `${task.id} declares releasedAt ("${task.releasedAt}") while status is "${task.status}" (only done tasks may declare releasedAt).`,
        });
      }

      // REL-003: Production ⊆ done drift
      if (latestTag && (task.status === 'ready' || task.status === 'review' || task.status === 'doing')) {
        if (shippedIds.has(task.id)) {
          findings.push({
            code: 'REL-003',
            severity: 'ERROR',
            taskId: task.id,
            file: task.file,
            message: `${task.id} is referenced in commits already tagged in ${latestTag.tag} but remains status: ${task.status} (expected done with releasedAt: "${latestTag.tag}").`,
          });
        } else if (task.status === 'ready' && tagTimeMs !== null) {
          const completedMs = parseTaskTimestamp(task.completedAt);
          if (completedMs !== null && completedMs <= tagTimeMs) {
            findings.push({
              code: 'REL-003',
              severity: strict ? 'ERROR' : 'WARNING',
              taskId: task.id,
              file: task.file,
              message: `${task.id} is status: ready with completedAt (${task.completedAt}) <= ${latestTag.tag} date (${latestTag.date.slice(0, 10)}). Reconcile to done if shipped, or ignore if intentionally deferred.`,
            });
          }
        }
      }
    }
  }

  const errors = findings.filter((f) => f.severity === 'ERROR');
  const warnings = findings.filter((f) => f.severity === 'WARNING');
  const ok = errors.length === 0 && (!strict || warnings.length === 0);

  return {
    ok,
    strict,
    repo: root,
    branch: currentBranch,
    baseBranch: resolvedBase,
    tag: latestTag?.tag || null,
    tagDate: latestTag?.date || null,
    packageVersion,
    notesSource: resolvedSource ? path.relative(root, resolvedSource.path) : null,
    notesVersion,
    trackedMode: backlog.exists,
    config,
    summary: {
      errors: errors.length,
      warnings: warnings.length,
      checkedTasks: backlog.tasks.length,
    },
    findings,
  };
}

function printHelp() {
  console.log(`
  ${c.bold('gripm-playbook')} ${c.dim('· Release Audit')}

  ${c.bold('Usage:')}
    playbook release audit [options]
    node scripts/release-audit.mjs [options]

  ${c.bold('Options:')}
    --repo <dir>       Target repository directory (default: cwd)
    --tag <vX.Y.Z>     Explicit release tag to audit against (default: latest semver tag on base branch)
    --base <branch>    Base trunk branch (default: .gripm/config.json release.baseBranch or "main")
    --source <path>    Canonical release notes source override
    --strict           Treat warnings (e.g. deferred ready tasks, internal IDs in notes body) as errors
    --json             Emit machine-readable JSON report
    --help, -h         Show this help message

  ${c.bold('Checks:')}
    REL-001  Version parity (package.json vs latest tag vs canonical release notes)
    REL-002  Anti-State-Lie (status: done task missing releasedAt)
    REL-003  Production ⊆ done drift (tasks shipped in tagged commits still in ready/doing/review)
    REL-004  Anti-Em-Dash in latest release title or notes
    REL-005  Internal tracking IDs in public release title
    REL-006  Internal tracking IDs in release notes body (WARNING, ERROR under --strict)
`);
}

export function runCli(argv = process.argv.slice(2)) {
  let repoDir = process.cwd();
  let tag = null;
  let baseBranch = null;
  let source = null;
  let strict = false;
  let json = false;

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--help' || arg === '-h') {
      printHelp();
      return 0;
    }
    if (arg === '--repo' || arg === '--cwd') {
      repoDir = argv[++i];
    } else if (arg === '--tag') {
      tag = argv[++i];
    } else if (arg === '--base') {
      baseBranch = argv[++i];
    } else if (arg === '--source') {
      source = argv[++i];
    } else if (arg === '--strict') {
      strict = true;
    } else if (arg === '--json' || arg === '--format=json') {
      json = true;
    } else if (arg === '--format') {
      const fmt = (argv[++i] || '').toLowerCase();
      if (fmt === 'json') json = true;
      else if (fmt !== 'text' && fmt !== 'human') {
        console.error(`Invalid --format value "${fmt}". Expected: text or json.`);
        process.exit(2);
      }
    } else if (arg.startsWith('-')) {
      console.error(`Unknown option: ${arg}`);
      process.exit(2);
    }
  }

  const report = auditRelease({ repoDir, tag, baseBranch, source, strict });

  if (json) {
    console.log(JSON.stringify(report, null, 2));
  } else {
    console.log(`\n  ${c.bold('gripm')} ${c.dim('· Release Audit')}\n`);
    console.log(`  ${c.dim('➜')}  ${c.dim('Repo:')}          ${report.repo}`);
    console.log(`  ${c.dim('➜')}  ${c.dim('Latest tag:')}    ${report.tag || '(none)'}`);
    console.log(`  ${c.dim('➜')}  ${c.dim('package.json:')}  ${report.packageVersion || '(none)'}`);
    console.log(`  ${c.dim('➜')}  ${c.dim('Notes source:')}  ${report.notesSource || '(none)'}${report.notesVersion ? ` (v${report.notesVersion})` : ''}`);
    console.log(`  ${c.dim('➜')}  ${c.dim('Mode:')}          ${report.trackedMode ? `Tracked (${report.summary.checkedTasks} tasks)` : 'Standalone'}\n`);

    if (report.findings.length === 0) {
      console.log(`  ${c.green('✔')} Release audit passed with 0 errors and 0 warnings.\n`);
    } else {
      for (const f of report.findings) {
        const badge = f.severity === 'ERROR' ? c.red(`[${f.code}]`) : c.yellow(`[${f.code}]`);
        console.log(`  ${badge} ${f.message}`);
      }
      console.log('');
      if (report.ok) {
        console.log(`  ${c.green('✔')} Passed with ${report.summary.warnings} warning(s).\n`);
      } else {
        console.log(`  ${c.red('✖')} Failed: ${report.summary.errors} error(s), ${report.summary.warnings} warning(s).\n`);
      }
    }
  }

  process.exit(report.ok ? 0 : 1);
}

if (isDirectEntrypoint(process.argv[1], __filename)) {
  runCli();
}
