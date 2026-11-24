#!/usr/bin/env node

/**
 * scripts/sync-root-skills.mjs
 *
 * Generates and synchronizes the root `skills/<skill-name>/` directory from
 * canonical `.agents/` skill sources (core + stack skills) for `skills.sh` and
 * `npx skills add` discovery.
 *
 * Usage:
 *   node scripts/sync-root-skills.mjs [--check] [--dry-run] [--root <dir>]
 *
 * Exit codes: 0 ok · 1 out of sync (--check) · 2 fatal
 */

import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkRootSkillsParity, syncRootSkills } from './lib/root-skills.mjs';
import { checkAntigravityPluginParity, syncAntigravityPlugin } from './lib/antigravity-plugin.mjs';

const DEFAULT_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function parseArgs(argv) {
  const opts = { root: DEFAULT_ROOT, check: false, dryRun: false, plugin: false, help: false };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--check') opts.check = true;
    else if (arg === '--dry-run') opts.dryRun = true;
    else if (arg === '--plugin') opts.plugin = true;
    else if ((arg === '--root' || arg === '--cwd') && argv[i + 1]) opts.root = path.resolve(argv[++i]);
    else if (arg.startsWith('--root=')) opts.root = path.resolve(arg.split('=')[1]);
    else if (arg === '--help' || arg === '-h') opts.help = true;
    else {
      console.error(`Unknown option: ${arg}`);
      process.exit(2);
    }
  }
  return opts;
}

const opts = parseArgs(process.argv.slice(2));

if (opts.help) {
  console.log('Usage: node scripts/sync-root-skills.mjs [--check] [--dry-run] [--plugin] [--root <dir>]');
  process.exit(0);
}

if (opts.check) {
  const errors = [];
  checkRootSkillsParity(opts.root, (_check, msg) => errors.push(msg));
  if (opts.plugin) {
    checkAntigravityPluginParity(opts.root, (_check, msg) => errors.push(msg));
  }
  if (errors.length) {
    for (const err of errors) console.error(`❌ ${err}`);
    process.exit(1);
  }
  console.log(
    opts.plugin
      ? '✅ Root skills/, agents/, and rules/AGENTS.md are in 100% parity with .agents/.'
      : '✅ Root skills/ mirror is in 100% parity with .agents/.',
  );
  process.exit(0);
}

try {
  const stats = syncRootSkills(opts.root, { dryRun: opts.dryRun });
  const prefix = opts.dryRun ? '[dry-run] ' : '';
  console.log(
    `${prefix}Synced ${stats.skills.length} skill(s) into skills/: created=${stats.created}, updated=${stats.updated}, unchanged=${stats.unchanged}, removed=${stats.removed}`,
  );
  if (opts.plugin) {
    const pluginStats = syncAntigravityPlugin(opts.root, { dryRun: opts.dryRun });
    console.log(
      `${prefix}Synced ${pluginStats.agents.length} agent(s) + ${pluginStats.rulesPath}: created=${pluginStats.created}, updated=${pluginStats.updated}, unchanged=${pluginStats.unchanged}, removed=${pluginStats.removed}`,
    );
  }
} catch (err) {
  console.error(`Fatal: ${err.message}`);
  process.exit(2);
}
