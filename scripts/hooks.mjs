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

import path from 'node:path';
import { isDirectEntrypoint } from './lib/cli-router.mjs';
import { c } from './lib/terminal.mjs';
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

  ${c.bold('Options:')}
    --target <git|claude|all>   Target surface (default: all)
    --strict                    Run verify with --strict in installed hooks
    --dry-run                   Preview changes without writing to disk
    --json                      Emit machine-readable JSON output
    --repo <dir>                Target repository directory (default: cwd)
    --help, -h                  Show this help message
`);
}

export function parseHooksArgs(argv = []) {
  const opts = {
    action: null,
    target: 'all',
    repo: process.cwd(),
    dryRun: false,
    strict: false,
    json: false,
    help: false,
  };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (!opts.action && ['install', 'status', 'uninstall'].includes(arg)) {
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
      case '--json':
        opts.json = true;
        break;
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

function printActions(title, result) {
  const suffix = result.dryRun ? ` ${c.yellow('(dry-run)')}` : '';
  console.log(`\n  ${c.bold('gripm')} ${c.dim(`· ${title}`)}${suffix}\n`);
  for (const act of result.actions) {
    const icon = act.status === 'error' ? c.red('✖') : act.status === 'skipped' ? c.yellow('▲') : act.status === 'unchanged' ? c.dim('•') : c.green('✔');
    const detail = act.reason ? ` ${c.dim(`(${act.reason})`)}` : '';
    const loc = act.path || act.target;
    console.log(`  ${icon} ${act.status.padEnd(10)} ${loc}${detail}`);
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

export function runHooks(argv = process.argv.slice(2)) {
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

  if (opts.action === 'status') {
    const status = getHooksStatus(opts.repo, opts.target);
    if (opts.json) console.log(JSON.stringify(status, null, 2));
    else printStatus(status);
    return status.claude?.error ? 1 : 0;
  }

  if (opts.action === 'install') {
    const result = installHooks(opts.repo, opts);
    if (opts.json) console.log(JSON.stringify(result, null, 2));
    else printActions('Hooks Install', result);
    return result.ok ? 0 : 1;
  }

  const result = uninstallHooks(opts.repo, opts);
  if (opts.json) console.log(JSON.stringify(result, null, 2));
  else printActions('Hooks Uninstall', result);
  return result.ok ? 0 : 1;
}

if (isDirectEntrypoint(process.argv[1], import.meta.url)) {
  process.exit(runHooks(process.argv.slice(2)));
}
