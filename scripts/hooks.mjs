#!/usr/bin/env node

/**
 * scripts/hooks.mjs
 *
 * Zero-token deterministic hook installer for Git (.git/hooks/pre-push or .husky/pre-push)
 * and Claude Code (.claude/settings.json Stop & TaskCompleted hooks).
 *
 * Usage:
 *   playbook hooks install [--target git|claude|all] [--strict] [--dry-run] [--repo <dir>]
 *   playbook hooks status [--target git|claude|all] [--json] [--repo <dir>]
 *   playbook hooks uninstall [--target git|claude|all] [--dry-run] [--repo <dir>]
 */

import fs from 'node:fs';
import path from 'node:path';
import { isDirectEntrypoint } from './lib/cli-router.mjs';
import { c } from './lib/terminal.mjs';
import { checkStructuralHealth, inspectDiffStructured } from './lib/anti-slop.mjs';
import { collectDiffContext, inspectUntrackedAntiSlopStructured } from './lib/diff-verify.mjs';
import { inspectBacklogReleaseIntegrity } from './lib/task-inspection.mjs';
import {
  VALID_TARGETS,
  getHooksStatus,
  installHooks,
  uninstallHooks,
} from './lib/hooks-manager.mjs';

function printHelp() {
  console.log(`
  ${c.bold('gripm-playbook')} ${c.dim('· Deterministic Hooks')}

  ${c.bold('Usage:')}
    playbook hooks install [options]     Install managed Git and/or Claude Code hooks
    playbook hooks status [options]      Show hook installation state (--json supported)
    playbook hooks uninstall [options]   Remove only Gripm-managed hook entries
    playbook hooks run --event <name>    Execute fast static diff gate for Claude Code hooks (exits 2 on failure)

  ${c.bold('Options:')}
    --target <auto|git|claude|all>  Target surface (default: auto for install, all for status/uninstall)
    --event <stop|task-completed>   Claude Code hook event for "hooks run" (default: stop)
    --strict                        Run verify/checks with --strict in installed hooks
    --dry-run                       Preview changes without writing to disk
    --yes, -y                       Non-interactive flag (accepted for CLI consistency)
    --json                          Emit machine-readable JSON output
    --repo <dir>                    Target repository directory (default: cwd)
    --help, -h                      Show this help message
`);
}

export function parseHooksArgs(argv = []) {
  const opts = {
    action: null,
    target: null,
    event: 'stop',
    repo: process.cwd(),
    dryRun: false,
    strict: false,
    yes: false,
    json: false,
    help: false,
  };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (!opts.action && ['install', 'status', 'uninstall', 'run'].includes(arg)) {
      opts.action = arg;
      continue;
    }
    switch (arg) {
      case '--target':
      case '-t': {
        const val = String(argv[++i] || '').toLowerCase();
        if (!VALID_TARGETS.includes(val)) {
          throw new Error(`Unknown target "${val}". Expected: ${VALID_TARGETS.join(', ')}`);
        }
        opts.target = val;
        break;
      }
      case '--event': {
        const val = String(argv[++i] || '').toLowerCase();
        if (!['stop', 'task-completed'].includes(val)) {
          throw new Error(`Unknown hook event "${val}". Expected: stop, task-completed`);
        }
        opts.event = val;
        break;
      }
      case '--repo':
      case '-r':
        opts.repo = path.resolve(argv[++i] || '.');
        break;
      case '--dry-run':
        opts.dryRun = true;
        break;
      case '--strict':
        opts.strict = true;
        break;
      case '--yes':
      case '-y':
        opts.yes = true;
        break;
      case '--json':
      case '--format=json':
        opts.json = true;
        break;
      case '--format': {
        const fmt = (argv[++i] || '').toLowerCase();
        if (fmt === 'json') opts.json = true;
        else if (fmt !== 'text' && fmt !== 'human') {
          throw new Error(`Invalid --format value "${fmt}". Expected: text or json.`);
        }
        break;
      }
      case '--help':
      case '-h':
      case 'help':
        opts.help = true;
        break;
      default:
        throw new Error(`Unknown option or action: ${arg}`);
    }
  }

  return opts;
}

function readHookStdinPayload() {
  if (process.stdin.isTTY) return null;
  try {
    const raw = fs.readFileSync(0, 'utf8').trim();
    if (!raw) return null;
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

export async function runClaudeHookGate(opts) {
  const payload = readHookStdinPayload();
  if (opts.event === 'stop' && payload?.stop_hook_active === true) {
    return 0;
  }

  const projectRoot = payload?.cwd ? path.resolve(payload.cwd) : opts.repo;
  const diffCtx = collectDiffContext(projectRoot);
  if (diffCtx.error) {
    process.stderr.write(`[gripm-playbook] Hook check error (${opts.event}): ${diffCtx.error}\n`);
    return 2;
  }

  if (diffCtx.isGitRepo && diffCtx.changedFiles.length === 0) {
    return 0;
  }

  const diagnostics = [
    ...inspectDiffStructured(diffCtx.diffText),
    ...inspectUntrackedAntiSlopStructured(projectRoot, diffCtx.untrackedFiles),
  ];
  const failures = diagnostics.map((d) => `[${d.code}] ${d.message}`);

  const health = await checkStructuralHealth(projectRoot, { strict: opts.strict });
  failures.push(...health.failures);

  if (fs.existsSync(path.join(projectRoot, 'backlog', 'tasks'))) {
    const releaseIntegrity = inspectBacklogReleaseIntegrity(projectRoot, {
      changedFiles: diffCtx.changedFiles,
      strict: opts.strict,
    });
    failures.push(...releaseIntegrity.failures);
  }

  if (failures.length > 0) {
    const lines = failures.slice(0, 10).map((f) => `  - ${f}`);
    if (failures.length > 10) {
      lines.push(`  - ... and ${failures.length - 10} more`);
    }
    process.stderr.write(
      `[gripm-playbook] ${opts.event} hook blocked (${failures.length} issue${failures.length === 1 ? '' : 's'}):\n` +
      `${lines.join('\n')}\n` +
      'Fix these anti-slop / structural issues before finishing.\n',
    );
    return 2;
  }

  return 0;
}

function printActions(title, result) {
  const suffix = result.dryRun ? ` ${c.yellow('(dry-run)')}` : '';
  console.log(`\n  ${c.bold('gripm')} ${c.dim(`· ${title}`)}${suffix}\n`);
  for (const act of result.actions) {
    const icon = act.status === 'error' ? c.red('✖') : act.status === 'skipped' ? c.yellow('▲') : act.status === 'unchanged' ? c.dim('•') : c.green('✔');
    const detail = act.reason ? ` ${c.dim(`(${act.reason})`)}` : '';
    const loc = act.path || act.target;
    console.log(`  ${icon} ${act.status.padEnd(10)} ${loc}${detail}`);
  }
  if (Array.isArray(result.warnings) && result.warnings.length > 0) {
    console.log('');
    for (const warn of result.warnings) {
      console.log(`  ${c.yellow('▲')} ${warn}`);
    }
  }
  console.log('');
}

function printStatus(status) {
  console.log(`\n  ${c.bold('gripm')} ${c.dim('· Hooks Status')}\n`);
  if (status.git) {
    const state = !status.git.available
      ? c.yellow('unavailable (no .git/ or .husky/)')
      : status.git.installed
        ? c.green(`installed (${status.git.path}${status.git.strict ? ', strict' : ''})`)
        : c.dim(`not installed (${status.git.path})`);
    console.log(`  • ${c.bold('git'.padEnd(8))} ${state}`);
  }
  if (status.claude) {
    const state = status.claude.error
      ? c.red(`error (${status.claude.error})`)
      : status.claude.installed
        ? c.green(`installed (${status.claude.path}: ${status.claude.events.join(', ')}${status.claude.strict ? ', strict' : ''})`)
        : status.claude.partial
          ? c.yellow(`partial (${status.claude.events.join(', ')})`)
          : c.dim(`not installed (${status.claude.path})`);
    console.log(`  • ${c.bold('claude'.padEnd(8))} ${state}`);
  }
  console.log('');
}

export async function runHooks(argv = process.argv.slice(2)) {
  let opts;
  try {
    opts = parseHooksArgs(argv);
  } catch (err) {
    console.error(`  ${c.red('✖')} ${err.message}`);
    return 2;
  }

  if (opts.help || !opts.action) {
    printHelp();
    return 0;
  }

  if (opts.action === 'run') {
    return await runClaudeHookGate(opts);
  }

  if (opts.action === 'status') {
    const status = getHooksStatus(opts.repo, opts.target || 'all');
    if (opts.json) console.log(JSON.stringify(status, null, 2));
    else printStatus(status);
    return status.claude?.error ? 1 : 0;
  }

  if (opts.action === 'install') {
    const result = installHooks(opts.repo, { ...opts, target: opts.target || 'auto' });
    if (opts.json) console.log(JSON.stringify(result, null, 2));
    else printActions('Hooks Install', result);
    return result.ok ? 0 : 1;
  }

  const result = uninstallHooks(opts.repo, { ...opts, target: opts.target || 'all' });
  if (opts.json) console.log(JSON.stringify(result, null, 2));
  else printActions('Hooks Uninstall', result);
  return result.ok ? 0 : 1;
}

if (isDirectEntrypoint(process.argv[1], import.meta.url)) {
  process.exit(await runHooks(process.argv.slice(2)));
}
