/**
 * scripts/lib/pyramid.mjs
 *
 * Verification pyramid step resolution and execution runner.
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { resolveTaskPath as resolveTaskPathFromDir } from './task-inspection.mjs';

const SCRIPT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

export function resolveProjectRoot(explicitRoot = null, targetPath = null) {
  if (explicitRoot) return path.resolve(explicitRoot);
  if (process.env.GRIPM_ROOT) return path.resolve(process.env.GRIPM_ROOT);

  if (targetPath) {
    const absTarget = path.resolve(targetPath);
    if (fs.existsSync(absTarget) || targetPath.includes('/') || targetPath.includes('\\')) {
      const targetRoot = fs.existsSync(absTarget) && fs.statSync(absTarget).isDirectory()
        ? absTarget
        : path.dirname(absTarget);
      const tempRoot = path.resolve(os.tmpdir());
      const relativeToTemp = path.relative(tempRoot, targetRoot);
      const targetIsInTemp = relativeToTemp === '' ||
        (relativeToTemp !== '..' &&
          !relativeToTemp.startsWith(`..${path.sep}`) &&
          !path.isAbsolute(relativeToTemp));
      let curr = targetRoot;
      while (true) {
        if (
          fs.existsSync(path.join(curr, 'backlog', 'tasks')) ||
          fs.existsSync(path.join(curr, '.git')) ||
          fs.existsSync(path.join(curr, '.playbook-manifest.json')) ||
          fs.existsSync(path.join(curr, 'package.json')) ||
          fs.existsSync(path.join(curr, 'AGENTS.md')) ||
          fs.existsSync(path.join(curr, '.agents', 'TEAM_PLAYBOOK.md')) ||
          fs.existsSync(path.join(curr, '.agents', 'STATE_MACHINE.md')) ||
          fs.existsSync(path.join(curr, '.agents', 'rules', 'git-workflow.md'))
        ) {
          return curr;
        }
        if (targetIsInTemp && curr === tempRoot) break;
        const parent = path.dirname(curr);
        if (parent === curr) break;
        curr = parent;
      }
      return targetRoot;
    }
  }

  const scriptParent = path.resolve(SCRIPT_DIR, '..');
  const isInNodeModules = SCRIPT_DIR.split(path.sep).includes('node_modules');
  const cwd = process.cwd();

  let isPlaybookRepo = false;
  try {
    const pkgPath = path.join(scriptParent, 'package.json');
    if (fs.existsSync(path.join(scriptParent, '.playbook-manifest.json')) && fs.existsSync(pkgPath)) {
      isPlaybookRepo = JSON.parse(fs.readFileSync(pkgPath, 'utf8')).name === '@gripm/playbook';
    }
  } catch {}

  const relCwdToParent = path.relative(scriptParent, cwd);
  const cwdIsOutsideScriptParent = relCwdToParent.startsWith('..') || path.isAbsolute(relCwdToParent);

  if (targetPath && !targetPath.includes('/') && !targetPath.includes('\\')) {
    const cwdTasks = path.join(cwd, 'backlog', 'tasks');
    if (fs.existsSync(cwdTasks) && resolveTaskPathFromDir(targetPath, cwdTasks)) return cwd;
    if (!isInNodeModules && !(isPlaybookRepo && cwdIsOutsideScriptParent)) {
      const parentTasks = path.join(scriptParent, 'backlog', 'tasks');
      if (fs.existsSync(parentTasks) && resolveTaskPathFromDir(targetPath, parentTasks)) return scriptParent;
    }
  }

  if (isInNodeModules) return cwd;
  if (isPlaybookRepo && cwdIsOutsideScriptParent) return cwd;

  if (!isPlaybookRepo && (fs.existsSync(path.join(scriptParent, 'package.json')) || fs.existsSync(path.join(scriptParent, 'backlog', 'tasks')))) {
    return scriptParent;
  }
  if (
    isPlaybookRepo &&
    cwd !== scriptParent &&
    (fs.existsSync(path.join(cwd, 'package.json')) ||
      fs.existsSync(path.join(cwd, 'backlog', 'tasks')) ||
      fs.existsSync(path.join(cwd, '.git')))
  ) {
    return cwd;
  }
  if (
    fs.existsSync(path.join(cwd, 'backlog', 'tasks')) ||
    fs.existsSync(path.join(cwd, 'package.json')) ||
    fs.existsSync(path.join(cwd, '.git'))
  ) {
    return cwd;
  }
  return scriptParent;
}

export function getExplicitRoot(argv = []) {
  for (let i = 0; i < argv.length; i++) {
    if ((argv[i] === '--root' || argv[i] === '--cwd') && argv[i + 1]) return argv[i + 1];
    if (argv[i].startsWith('--root=')) return argv[i].split('=')[1];
    if (argv[i].startsWith('--cwd=')) return argv[i].split('=')[1];
  }
  return null;
}

export const DEFAULT_STEP_TIMEOUT_MS = 2 * 60 * 1000; // 2 minutes (Anti-Hanging Guardrail)

export function readScripts(root) {
  try {
    return JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')).scripts || {};
  } catch {
    return {};
  }
}

export function resolvePyramidSteps(root, pyramidSteps = []) {
  const scripts = readScripts(root);
  const has = (name) => Boolean(scripts[name]);
  return pyramidSteps.map((step) => {
    const candidates = [step.script, ...(step.fallbackScripts || [])];
    const resolvedScript = candidates.find((name) => has(name)) ?? step.script;
    return { ...step, script: resolvedScript, available: has(resolvedScript) };
  });
}

export function runPyramidStep(step, root, options = {}) {
  if (typeof step.runner === 'function') {
    return step.runner(root);
  }

  if (!step.available) {
    return step.optional
      ? { state: 'skipped', detail: `not applicable to this project (no "${step.script}" script)` }
      : {
          state: 'failed',
          detail: `blocking step has no "${step.script}" script in package.json; it cannot be certified on a step that never ran`,
        };
  }

  const timeoutMs =
    typeof options.timeout === 'number' && options.timeout > 0
      ? options.timeout
      : (typeof step.timeout === 'number' && step.timeout > 0 ? step.timeout : DEFAULT_STEP_TIMEOUT_MS);

  const result = spawnSync('npm', ['run', '--silent', step.script], {
    cwd: root,
    encoding: 'utf8',
    shell: process.platform === 'win32',
    timeout: timeoutMs,
  });

  if (result.error) {
    const isTimeout = result.error.code === 'ETIMEDOUT' || /timed? ?out/i.test(result.error.message);
    const detail = isTimeout
      ? `step timed out after ${Math.round(timeoutMs / 1000)}s (anti-hanging guardrail). Test runner or server hung.`
      : result.error.message;
    return { state: 'failed', detail };
  }
  if (result.status !== 0) {
    const tail = `${result.stdout || ''}${result.stderr || ''}`.trim().split('\n').slice(-4).join('\n      ');
    return { state: 'failed', detail: `exit code ${result.status}${tail ? `\n      ${tail}` : ''}` };
  }
  return { state: 'passed', detail: '' };
}

export function executePyramid(steps, root, options = {}) {
  const outcomes = [];
  let pyramidFailed = false;
  let pyramidRan = 0;

  for (const step of steps) {
    const outcome = runPyramidStep(step, root, options);
    outcomes.push({ step, outcome });
    if (outcome.state === 'skipped') continue;
    pyramidRan += 1;
    if (outcome.state !== 'passed') {
      pyramidFailed = true;
    }
  }

  return { outcomes, pyramidFailed, pyramidRan };
}
