#!/usr/bin/env node

/**
 * scripts/gate-review-items.mjs
 *
 * CI entry point: runs the executable QA gate over every item in `review`.
 *
 * A gate that only ever runs by hand is a gate that gets skipped. This makes the
 * check mechanical on every push.
 *
 * Exit-code contract of `gate-qa.mjs`:
 *   0 -> certified
 *   1 -> failed
 *   2 -> inspection-only (never certifies), or usage error
 *
 * This script runs `--no-run` on purpose: the repository's own `validate` and
 * `test` steps already ran earlier in the CI job, and the point here is that
 * every item awaiting certification still satisfies the task-level rules. Exit
 * 2 is therefore the success code for this check, not a failure.
 *
 * Exit codes: 0 all items pass · 1 at least one item fails · 2 fatal
 */

import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { readFrontmatter } from './gate-qa.mjs';
import { collectDiffContext, getBaseRef } from './lib/diff-verify.mjs';
import { resolveStepTimeoutMs } from './lib/pyramid.mjs';
import { inspectBacklogReleaseIntegrity } from './lib/task-inspection.mjs';

const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));

function isPlaybookPackageDir(dir) {
  try {
    const pkgPath = path.join(dir, 'package.json');
    return fs.existsSync(path.join(dir, '.playbook-manifest.json'))
      && fs.existsSync(pkgPath)
      && JSON.parse(fs.readFileSync(pkgPath, 'utf8')).name === '@gripm/playbook';
  } catch {
    return false;
  }
}

function resolveRoot() {
  for (let i = 2; i < process.argv.length; i++) {
    if ((process.argv[i] === '--root' || process.argv[i] === '--cwd') && process.argv[i + 1]) {
      return path.resolve(process.argv[i + 1]);
    }
    if (process.argv[i].startsWith('--root=')) return path.resolve(process.argv[i].split('=')[1]);
    if (process.argv[i].startsWith('--cwd=')) return path.resolve(process.argv[i].split('=')[1]);
  }
  if (process.env.GRIPM_ROOT) return path.resolve(process.env.GRIPM_ROOT);
  const isInNodeModules = SCRIPT_DIR.split(path.sep).includes('node_modules');
  const scriptParent = path.resolve(SCRIPT_DIR, '..');
  const cwd = process.cwd();
  if (isInNodeModules) return cwd;
  const relCwd = path.relative(scriptParent, cwd);
  const cwdIsOutside = relCwd.startsWith('..') || path.isAbsolute(relCwd);
  if (isPlaybookPackageDir(scriptParent) && cwdIsOutside && !isPlaybookPackageDir(cwd)) {
    return cwd;
  }
  if (fs.existsSync(path.join(scriptParent, 'backlog', 'tasks'))) {
    return scriptParent;
  }
  return cwd;
}

const ROOT = resolveRoot();
const TASKS_DIR = path.join(ROOT, 'backlog', 'tasks');
const LOCAL_GATE = path.join(ROOT, 'scripts', 'gate-qa.mjs');
const GATE = fs.existsSync(LOCAL_GATE) ? LOCAL_GATE : path.join(SCRIPT_DIR, 'gate-qa.mjs');

const statusOf = (content) => readFrontmatter(content)?.status;

function main() {
  const args = process.argv.slice(2);
  if (args.includes('--help') || args.includes('-h')) {
    console.log('Usage: npx -y @gripm/playbook review [--strict] [--json|--format json] [--root <dir>] [--timeout <seconds>]');
    return 0;
  }

  const formatJson = args.includes('--json')
    || args.includes('--format=json')
    || (args.includes('--format') && args[args.indexOf('--format') + 1] === 'json');

  let timeoutMs;
  try {
    timeoutMs = resolveStepTimeoutMs(args, ROOT);
  } catch (err) {
    if (formatJson) {
      console.log(JSON.stringify({
        root: ROOT,
        passed: false,
        error: err.message,
      }, null, 2));
    } else {
      console.error(`  ✖ ${err.message}`);
    }
    return 2;
  }

  if (!fs.existsSync(TASKS_DIR)) {
    if (formatJson) {
      console.log(JSON.stringify({
        root: ROOT,
        tasksDirExists: false,
        items: [],
        failed: 0,
        passed: true,
        message: 'No backlog/tasks directory; nothing to gate.',
      }, null, 2));
    } else {
      console.log('No backlog/tasks directory; nothing to gate. Run "npx -y @gripm/playbook verify" (or "gate --diff") for taskless verification.');
    }
    return 0;
  }

  const reviewItems = fs
    .readdirSync(TASKS_DIR)
    .filter((name) => name.endsWith('.md'))
    .map((name) => ({ name, file: path.join(TASKS_DIR, name) }))
    .filter(({ file }) => statusOf(fs.readFileSync(file, 'utf8')) === 'review');

  const isStrict = args.includes('--strict');
  const baseRef = getBaseRef(args);
  const diffCtx = collectDiffContext(ROOT, { baseRef });
  const releaseIntegrity = inspectBacklogReleaseIntegrity(ROOT, {
    tasksDir: TASKS_DIR,
    changedFiles: diffCtx.changedFiles,
    strict: isStrict,
  });
  const releaseFailed = releaseIntegrity.failures.length > 0;

  if (!reviewItems.length) {
    if (formatJson) {
      console.log(JSON.stringify({
        root: ROOT,
        tasksDirExists: true,
        items: [],
        releaseIntegrity: {
          passed: !releaseFailed,
          failures: releaseIntegrity.failures,
          warnings: releaseIntegrity.warnings,
        },
        failed: releaseIntegrity.failures.length,
        passed: !releaseFailed,
        message: releaseFailed
          ? 'Backlog release integrity check failed.'
          : 'No items in review; nothing to gate.',
      }, null, 2));
      return releaseFailed ? 1 : 0;
    }
    for (const w of releaseIntegrity.warnings) {
      console.log(`  ▲ ${w}`);
    }
    if (releaseFailed) {
      console.log('  FAIL  backlog release integrity');
      for (const f of releaseIntegrity.failures) {
        console.log(`        ✖ ${f}`);
      }
      return 1;
    }
    console.log('No items in review; nothing to gate.');
    return 0;
  }

  if (!formatJson) {
    console.log(`Gating ${reviewItems.length} item(s) in review...\n`);
  }

  let failed = 0;
  const timeoutSec = String(timeoutMs / 1000);
  const extraFlags = [
    ...(isStrict ? ['--strict'] : []),
    '--timeout',
    timeoutSec,
  ];
  const itemResults = [];
  for (const { name, file } of reviewItems) {
    const result = spawnSync(process.execPath, [GATE, file, '--no-run', '--root', ROOT, ...extraFlags], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
      timeout: timeoutMs,
      env: { ...process.env, GRIPM_ROOT: ROOT },
    });
    const code = result.status;
    const detail = `${result.stdout || ''}${result.stderr || ''}`;
    const passed = code === 2;
    if (!passed) failed += 1;

    itemResults.push({
      file: name,
      passed,
      exitCode: code,
      findings: detail.split('\n').filter((l) => l.includes('✖') || l.includes('❌')).map((l) => l.trim()),
    });

    if (!formatJson) {
      if (passed) {
        console.log(`  ok    ${name}`);
        for (const line of detail.split('\n').filter((l) => l.includes('▲'))) {
          console.log(`        ${line.trim()}`);
        }
      } else {
        console.log(`  FAIL  ${name} (exit ${code})`);
        for (const line of detail.split('\n').filter((l) => l.includes('✖') || l.includes('❌'))) {
          console.log(`        ${line.trim()}`);
        }
      }
    }
  }

  if (formatJson) {
    console.log(JSON.stringify({
      root: ROOT,
      tasksDirExists: true,
      items: itemResults,
      releaseIntegrity: {
        passed: !releaseFailed,
        failures: releaseIntegrity.failures,
        warnings: releaseIntegrity.warnings,
      },
      failed: failed + releaseIntegrity.failures.length,
      passed: failed === 0 && !releaseFailed,
    }, null, 2));
    return (failed || releaseFailed) ? 1 : 0;
  }

  for (const w of releaseIntegrity.warnings) {
    console.log(`  ▲ ${w}`);
  }
  if (releaseFailed) {
    console.log('  FAIL  backlog release integrity');
    for (const f of releaseIntegrity.failures) {
      console.log(`        ✖ ${f}`);
    }
  }

  console.log('');
  if (failed || releaseFailed) {
    if (failed) {
      console.log(`${failed} item(s) in review do not satisfy the gate.`);
    }
    if (releaseFailed) {
      console.log(`${releaseIntegrity.failures.length} backlog release integrity check(s) failed.`);
    }
    return 1;
  }
  console.log(`All ${reviewItems.length} item(s) in review satisfy the task-level gate.`);
  return 0;
}

process.exit(main());