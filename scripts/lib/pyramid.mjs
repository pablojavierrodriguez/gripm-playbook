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

function parseTimeoutSecondsValue(raw, sourceLabel, { requireNumberType = false } = {}) {
  if (requireNumberType) {
    if (typeof raw !== 'number' || !Number.isFinite(raw) || raw <= 0) {
      throw new Error(
        `Invalid ${sourceLabel} (${JSON.stringify(raw)}): must be a positive number of seconds (> 0).`,
      );
    }
    return Math.round(raw * 1000);
  }

  const trimmed = String(raw).trim();
  const num = trimmed === '' ? Number.NaN : Number(trimmed);
  if (!Number.isFinite(num) || num <= 0) {
    throw new Error(
      `Invalid ${sourceLabel} "${raw}": must be a positive number of seconds (> 0).`,
    );
  }
  return Math.round(num * 1000);
}

/**
 * Resolve verification step timeout in milliseconds using explicit precedence:
 * 1. CLI `--timeout <seconds>` / `--timeout=<seconds>`
 * 2. Environment variable `PLAYBOOK_TIMEOUT` (seconds)
 * 3. Project config `.playbookrc.json` (`{ "timeout": <seconds> }`)
 * 4. Project `package.json` (`{ "playbook": { "timeout": <seconds> } }`)
 * 5. Default `DEFAULT_STEP_TIMEOUT_MS` (120000 ms / 120s)
 */
export function resolveStepTimeoutMs(argv = [], projectRoot = process.cwd(), env = process.env) {
  let cliRaw;
  let hasCliFlag = false;

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--timeout') {
      hasCliFlag = true;
      const next = argv[i + 1];
      if (next === undefined || next.startsWith('--')) {
        throw new Error(
          'Invalid --timeout value: missing value. Expected a positive number of seconds (e.g. --timeout 300).',
        );
      }
      cliRaw = next;
      i += 1;
    } else if (arg.startsWith('--timeout=')) {
      hasCliFlag = true;
      const val = arg.slice('--timeout='.length);
      if (val === '') {
        throw new Error(
          'Invalid --timeout value: missing value. Expected a positive number of seconds (e.g. --timeout=300).',
        );
      }
      cliRaw = val;
    }
  }

  if (hasCliFlag) {
    return parseTimeoutSecondsValue(cliRaw, '--timeout value');
  }

  if (env && env.PLAYBOOK_TIMEOUT !== undefined && env.PLAYBOOK_TIMEOUT !== '') {
    return parseTimeoutSecondsValue(env.PLAYBOOK_TIMEOUT, 'PLAYBOOK_TIMEOUT value');
  }

  if (projectRoot) {
    const rcPath = path.join(projectRoot, '.playbookrc.json');
    if (fs.existsSync(rcPath)) {
      let rc;
      try {
        rc = JSON.parse(fs.readFileSync(rcPath, 'utf8'));
      } catch (err) {
        throw new Error(`Invalid .playbookrc.json: ${err.message}`);
      }
      if (rc && typeof rc === 'object' && Object.prototype.hasOwnProperty.call(rc, 'timeout') && rc.timeout !== undefined) {
        return parseTimeoutSecondsValue(rc.timeout, '"timeout" in .playbookrc.json', { requireNumberType: true });
      }
    }

    const pkgPath = path.join(projectRoot, 'package.json');
    if (fs.existsSync(pkgPath)) {
      let pkg = null;
      try {
        pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
      } catch {
        pkg = null;
      }
      const pkgTimeout = pkg?.playbook && typeof pkg.playbook === 'object' ? pkg.playbook.timeout : undefined;
      if (pkg?.playbook && typeof pkg.playbook === 'object' && Object.prototype.hasOwnProperty.call(pkg.playbook, 'timeout') && pkgTimeout !== undefined) {
        return parseTimeoutSecondsValue(pkgTimeout, '"playbook.timeout" in package.json', { requireNumberType: true });
      }
    }
  }

  return DEFAULT_STEP_TIMEOUT_MS;
}

export function readScripts(root) {
  try {
    return JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')).scripts || {};
  } catch {
    return {};
  }
}

const CODE_VERIFICATION_SCRIPTS = ['validate', 'typecheck', 'lint', 'check', 'test', 'build'];
const NPM_DEFAULT_TEST_PLACEHOLDER = /echo\s+["']?Error:\s*no test specified["']?/i;

export function hasCodeVerificationScript(scripts = {}) {
  return CODE_VERIFICATION_SCRIPTS.some((key) => {
    const val = scripts?.[key];
    if (typeof val !== 'string' || !val.trim()) return false;
    if (key === 'test' && NPM_DEFAULT_TEST_PLACEHOLDER.test(val)) return false;
    return true;
  });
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

export function detectZeroTestSuite(stdout = '', stderr = '') {
  const combined = `${stdout || ''}\n${stderr || ''}`.replace(/\x1b\[[0-9;]*m/g, '');
  if (/^(?:#|ℹ)\s*tests\s+0\b/m.test(combined)) return 'node:test reported 0 tests executed';
  if (/\bno test files found\b/i.test(combined)) return 'test runner reported no test files found';
  if (/\bno tests found\b/i.test(combined)) return 'test runner reported no tests found';
  if (/\bcollected 0 items\b/i.test(combined) || /\bno tests ran\b/i.test(combined)) return 'pytest reported 0 tests ran';
  if (/\b0 passing\b/i.test(combined) && !/\b[1-9]\d*\s+passing\b/i.test(combined)) {
    return 'test runner reported 0 passing tests';
  }
  return null;
}

export function runPyramidStep(step, root, options = {}) {
  const timeoutMs =
    typeof options.timeout === 'number' && options.timeout > 0
      ? options.timeout
      : (typeof step.timeout === 'number' && step.timeout > 0 ? step.timeout : DEFAULT_STEP_TIMEOUT_MS);

  if (typeof step.runner === 'function') {
    return step.runner(root, { timeout: timeoutMs });
  }

  if (!step.available) {
    return step.optional
      ? { state: 'skipped', detail: `not applicable to this project (no "${step.script}" script)` }
      : {
          state: 'failed',
          detail: `blocking step has no "${step.script}" script in package.json; it cannot be certified on a step that never ran`,
        };
  }

  const childEnv = { ...process.env };
  delete childEnv.NODE_TEST_CONTEXT;
  const result = spawnSync('npm', ['run', '--silent', step.script], {
    cwd: root,
    encoding: 'utf8',
    shell: process.platform === 'win32',
    timeout: timeoutMs,
    env: childEnv,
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
  if (step.id === 'test') {
    const zeroReason = detectZeroTestSuite(result.stdout, result.stderr);
    if (zeroReason) {
      return {
        state: 'failed',
        detail: `${zeroReason}; add at least one real test so the gate cannot pass on an empty suite`,
      };
    }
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

export function createRuntimePyramidStep(root, isStrict = false, scriptDir = null) {
  const cfgPath = path.join(root, '.uxaudit.json');
  if (!fs.existsSync(cfgPath)) return null;
  let runtimeCfg = null;
  try {
    const parsed = JSON.parse(fs.readFileSync(cfgPath, 'utf8'));
    runtimeCfg = parsed && typeof parsed.runtime === 'object' && parsed.runtime !== null ? parsed.runtime : null;
  } catch {
    return null;
  }
  if (!runtimeCfg || (!runtimeCfg.url && !runtimeCfg.cmd)) return null;
  const runtimeScript = path.resolve(scriptDir || path.resolve(path.dirname(new URL(import.meta.url).pathname), '..'), 'audit-runtime.mjs');
  if (!fs.existsSync(runtimeScript)) return null;

  return {
    id: 'audit:runtime',
    label: 'Runtime UX audit',
    blocking: true,
    available: true,
    runner: (r, opts = {}) => {
      const args = [runtimeScript, '--root', r, '--json', isStrict ? '--strict' : '--allow-missing-browser'];
      if (fs.existsSync(path.join(r, 'ux-runtime-baseline.json'))) args.push('--ratchet');
      const res = spawnSync(process.execPath, args, { cwd: r, encoding: 'utf8', timeout: opts.timeout });
      if (res.error) {
        const isTimeout = res.error.code === 'ETIMEDOUT' || /timed? ?out/i.test(res.error.message);
        return { state: 'failed', detail: isTimeout ? `step timed out after ${Math.round((opts.timeout || 0) / 1000)}s (anti-hanging guardrail)` : res.error.message };
      }
      if (res.status === 0) {
        try {
          const data = JSON.parse(res.stdout || '{}');
          if (data.skipped) return { state: 'skipped', detail: data.skipReason || 'no local browser found' };
        } catch {}
        return { state: 'passed', detail: 'runtime UX invariants passed' };
      }
      const tail = `${res.stdout || ''}${res.stderr || ''}`.trim().split('\n').slice(-4).join('\n      ');
      return { state: 'failed', detail: `runtime UX audit failed (exit code ${res.status})${tail ? `\n      ${tail}` : ''}` };
    },
  };
}
