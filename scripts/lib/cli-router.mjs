/**
 * scripts/lib/cli-router.mjs
 *
 * Unified CLI routing and dispatcher for @gripm/playbook commands.
 * Dispatches subcommands (init, sync, gate, audit, check-loc, review).
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { c } from './terminal.mjs';
import { loadCatalogFromManifest, applySelectionFlag, parseHarnessSelection } from './selection.mjs';

const SCRIPT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

export function isDirectEntrypoint(argv1, moduleUrlOrPath) {
  if (!argv1) return false;
  const targetPath = moduleUrlOrPath.startsWith('file://')
    ? fileURLToPath(moduleUrlOrPath)
    : path.resolve(moduleUrlOrPath);
  const entryPath = path.resolve(argv1);
  if (entryPath === targetPath) return true;
  try {
    return fs.realpathSync(entryPath) === fs.realpathSync(targetPath);
  } catch {
    return false;
  }
}

export const PUBLIC_CLI_COMMANDS = [
  'init',
  'sync',
  'hooks',
  'gate',
  'verify',
  'audit',
  'audit-repo',
  'audit-harness',
  'check-loc',
  'commit-msg',
  'release',
  'extract-notes',
  'explain',
  'review',
  'help',
];

export function printCliHelp() {
  console.log(`
  ${c.bold('gripm-playbook')} ${c.dim('· Multi-Agent Agile Delivery Framework')}

  ${c.bold('Usage:')}
    playbook <command> [options]
    npx -y @gripm/playbook <command> [options]

  ${c.bold('Commands:')}

  ${c.bold('Setup & Hooks:')}
    ${c.cyan('init')}               Minimalist onboarding with 4 opt-in modules (--board, --sprints, --roles, --ci)
    ${c.cyan('sync')}               Update canonical framework files and stack packs safely
    ${c.cyan('hooks')} <action>     Install, inspect, or uninstall Git and Claude Code verification hooks

  ${c.bold('Verification & Gates:')}
    ${c.cyan('verify')}             Verify current diff without a backlog (standalone default)
    ${c.cyan('gate')} <TASK-ID>     Certify a backlog task review -> ready (also: start, submit, unblock)
    ${c.cyan('review')}             CI batch gate for all backlog tasks currently in review

  ${c.bold('Audits (all support --json and --strict):')}
    ${c.cyan('audit')}              UX & a11y audit: static code by default, or live browser with --url / --cmd
    ${c.cyan('audit-repo')}         Codebase health score, LOC hotspots, anti-slop & doc drift
    ${c.cyan('audit-harness')}      Instruction file & MCP config bloat auditor (HARNESS-001..005)
    ${c.cyan('check-loc')}          File line budget (< 1000 LOC) checker with --ratchet

  ${c.bold('Release & Utilities:')}
    ${c.cyan('release')} <action>   Release governance: audit (version parity/drift) or extract (notes)
    ${c.cyan('extract-notes')}      Extract or validate release notes (shortcut for release extract)
    ${c.cyan('commit-msg')}         Validate Conventional Commits format and English wording
    ${c.cyan('explain')} <CODE>     Offline fix guidance for GATE-*, SLOP-*, DRIFT-*, HARNESS-* codes
    ${c.cyan('help')}               Show this help message

  ${c.bold('Examples:')}
    npx -y @gripm/playbook verify
    npx -y @gripm/playbook audit --json
    npx -y @gripm/playbook audit-repo --json
    npx -y @gripm/playbook audit-harness --strict
    npx -y @gripm/playbook check-loc --json
    npx -y @gripm/playbook hooks install --target all
    npx -y @gripm/playbook release audit --json
    npx -y @gripm/playbook explain HARNESS-001
    npx -y @gripm/playbook init --yes
`);
}

export function routeCli(subcommand, rest, fallbackSync) {
  if (subcommand === 'init') {
    import('../init.mjs')
      .then((module) => module.runInit(rest))
      .catch((err) => {
        console.error('Fatal:', err.message);
        process.exit(2);
      });
  } else if (subcommand === 'gate' || subcommand === 'gate-qa') {
    import('../gate-qa.mjs')
      .then(async (module) => {
        const sub = rest[0];
        if (sub === 'unblock') module.unblockMain(rest.slice(1));
        else if (sub === 'start') module.startMain(rest.slice(1));
        else if (sub === 'submit') module.submitMain(rest.slice(1));
        else if (sub === 'diff') {
          const tail = rest.slice(1);
          const args = tail.includes('--autonomous') ? tail : ['--autonomous', ...tail];
          await module.diffMain(args);
        } else {
          const args = rest.includes('--autonomous') ? rest : ['--autonomous', ...rest];
          await module.main(args);
        }
      })
      .catch((err) => {
        console.error('Fatal:', err.message);
        process.exit(2);
      });
  } else if (subcommand === 'verify') {
    import('../gate-qa.mjs')
      .then(async (module) => {
        const args = [...rest];
        if (!args.includes('--autonomous')) args.unshift('--autonomous');
        if (!args.includes('--diff')) args.unshift('--diff');
        await module.diffMain(args);
      })
      .catch((err) => {
        console.error('Fatal:', err.message);
        process.exit(2);
      });
  } else if (subcommand === 'audit' || subcommand === 'audit-ux') {
    const isRuntime = rest.some((arg) => arg === '--url' || arg.startsWith('--url=') || arg === '--cmd' || arg.startsWith('--cmd='));
    const auditScript = path.join(SCRIPT_DIR, isRuntime ? 'audit-runtime.mjs' : 'audit-ux-code.cjs');
    const result = spawnSync(process.execPath, [auditScript, ...rest], {
      stdio: 'inherit',
      env: process.env,
    });
    process.exit(result.status ?? 0);
  } else if (subcommand === 'audit-runtime') {
    const runtimeScript = path.join(SCRIPT_DIR, 'audit-runtime.mjs');
    const result = spawnSync(process.execPath, [runtimeScript, ...rest], {
      stdio: 'inherit',
      env: process.env,
    });
    process.exit(result.status ?? 0);
  } else if (subcommand === 'audit-repo') {
    const auditScript = path.join(SCRIPT_DIR, 'audit-engine.mjs');
    const result = spawnSync(process.execPath, [auditScript, ...rest], {
      stdio: 'inherit',
      env: process.env,
    });
    process.exit(result.status ?? 0);
  } else if (subcommand === 'audit-harness') {
    const harnessScript = path.join(SCRIPT_DIR, 'audit-harness.mjs');
    const result = spawnSync(process.execPath, [harnessScript, ...rest], {
      stdio: 'inherit',
      env: process.env,
    });
    process.exit(result.status ?? 0);
  } else if (subcommand === 'hooks') {
    const hooksScript = path.join(SCRIPT_DIR, 'hooks.mjs');
    const result = spawnSync(process.execPath, [hooksScript, ...rest], {
      stdio: 'inherit',
      env: process.env,
    });
    process.exit(result.status ?? 0);
  } else if (subcommand === 'check-loc' || subcommand === 'loc') {
    const checkLocScript = path.join(SCRIPT_DIR, 'check-loc.mjs');
    const result = spawnSync(process.execPath, [checkLocScript, ...rest], {
      stdio: 'inherit',
      env: process.env,
    });
    process.exit(result.status ?? 0);
  } else if (subcommand === 'review' || subcommand === 'gate-review') {
    if (rest.includes('--diff')) {
      import('../gate-qa.mjs')
        .then(async (module) => {
          const args = [...rest];
          if (!args.includes('--autonomous')) args.unshift('--autonomous');
          await module.diffMain(args);
        })
        .catch((err) => {
          console.error('Fatal:', err.message);
          process.exit(2);
        });
      return;
    }
    const reviewScript = path.join(SCRIPT_DIR, 'gate-review-items.mjs');
    const result = spawnSync(process.execPath, [reviewScript, ...rest], {
      stdio: 'inherit',
      env: { ...process.env, GRIPM_ROOT: process.cwd() },
    });
    process.exit(result.status ?? 0);
  } else if (subcommand === 'commit-msg' || subcommand === 'validate-commit' || subcommand === 'commit') {
    const commitScript = path.join(SCRIPT_DIR, 'validate-commit-msg.mjs');
    const result = spawnSync(process.execPath, [commitScript, ...rest], {
      stdio: 'inherit',
      env: process.env,
    });
    process.exit(result.status ?? 0);
  } else if (subcommand === 'release') {
    const action = rest[0];
    if (action === 'audit') {
      const auditScript = path.join(SCRIPT_DIR, 'release-audit.mjs');
      const result = spawnSync(process.execPath, [auditScript, ...rest.slice(1)], {
        stdio: 'inherit',
        env: process.env,
      });
      process.exit(result.status ?? 0);
    } else if (action === 'extract' || action === 'notes') {
      const extractScript = path.join(SCRIPT_DIR, 'extract-release-notes.mjs');
      const result = spawnSync(process.execPath, [extractScript, ...rest.slice(1)], {
        stdio: 'inherit',
        env: process.env,
      });
      process.exit(result.status ?? 0);
    } else if (!action || action === '--help' || action === '-h' || action === 'help') {
      console.log(`
  ${c.bold('gripm-playbook')} ${c.dim('· Release Governance')}

  ${c.bold('Usage:')}
    playbook release audit [options]     Audit version parity, Anti-State-Lie, Production ⊆ done drift, and editorial hygiene
    playbook release extract [options]   Extract or validate release notes (--stdout, --title-only, --check)
`);
      process.exit(0);
    } else {
      console.error(`Unknown release subcommand: "${action}". Expected "audit" or "extract".`);
      process.exit(2);
    }
  } else if (subcommand === 'release-audit') {
    const auditScript = path.join(SCRIPT_DIR, 'release-audit.mjs');
    const result = spawnSync(process.execPath, [auditScript, ...rest], {
      stdio: 'inherit',
      env: process.env,
    });
    process.exit(result.status ?? 0);
  } else if (subcommand === 'extract-notes' || subcommand === 'extract-release-notes') {
    const extractScript = path.join(SCRIPT_DIR, 'extract-release-notes.mjs');
    const result = spawnSync(process.execPath, [extractScript, ...rest], {
      stdio: 'inherit',
      env: process.env,
    });
    process.exit(result.status ?? 0);
  } else if (subcommand === 'explain') {
    const explainScript = path.join(SCRIPT_DIR, 'explain.mjs');
    const result = spawnSync(process.execPath, [explainScript, ...rest], {
      stdio: 'inherit',
      env: process.env,
    });
    process.exit(result.status ?? 0);
  } else if (subcommand === 'help' || (subcommand && (subcommand === '--help' || subcommand === '-h') && rest.length === 0)) {
    printCliHelp();
  } else {
    fallbackSync(subcommand === 'sync' ? rest : [subcommand, ...rest].filter(Boolean));
  }
}

export function parseSyncArgs(argv) {
  const catalog = loadCatalogFromManifest();
  const opts = {
    repo: process.cwd(), source: null, tag: null, remote: null, stacks: [], rawHarnesses: [], harnesses: null,
    initAgents: false, dryRun: false, force: false, yes: false, manifest: true,
    adopt: false, history: true, listStacks: false, help: false, installScripts: false,
    methodology: null,
    skills: null, rules: null, scripts: null, docs: null, noSkills: false, noRules: false, noScripts: false, noDocs: false,
  };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    const next = () => argv[++i];
    switch (arg) {
      case 'sync': break;
      case '--repo': case '-r': opts.repo = path.resolve(next()); break;
      case '--source': case '--from': opts.source = path.resolve(next()); break;
      case '--tag': case '-t': case '--branch': case '-b': opts.tag = next(); break;
      case '--remote': opts.remote = next(); break;
      case '--methodology': {
        const val = (next() || '').toLowerCase();
        if (val !== 'kanban' && val !== 'scrum') { console.error(`Unknown methodology "${val}". Available: kanban, scrum`); process.exit(2); }
        opts.methodology = val; break;
      }
      case '--stack': case '-s': opts.stacks.push(next()); break;
      case '--harness': case '--harnesses': opts.rawHarnesses.push(next()); break;
      case '--no-harness': case '--no-harnesses': opts.rawHarnesses.push('none'); break;
      case '--skills': case '--scripts': case '--no-scripts': case '--docs': case '--no-docs':
      case '--rules': case '--no-rules':
        applySelectionFlag(arg, next, catalog, opts);
        break;
      case '--init-agents': opts.initAgents = true; break;
      case '--install-scripts': opts.installScripts = true; break;
      case '--dry-run': opts.dryRun = true; break;
      case '--force': opts.force = true; break;
      case '--adopt': opts.adopt = true; break;
      case '--no-history': opts.history = false; break;
      case '--yes': case '-y': opts.yes = true; break;
      case '--no-manifest': opts.manifest = false; break;
      case '--list-stacks': opts.listStacks = true; break;
      case '--help': case '-h': opts.help = true; break;
      default:
        console.error(`Unknown option: ${arg}`);
        process.exit(2);
    }
  }

  if (opts.rawHarnesses.length) {
    try { opts.harnesses = parseHarnessSelection(opts.rawHarnesses); }
    catch (err) { console.error(`Fatal: ${err.message}`); process.exit(2); }
  }
  if (opts.skills !== null || opts.rules !== null || opts.scripts !== null || opts.docs !== null || opts.noScripts || opts.noDocs || opts.noRules) {
    opts.selection = { skills: opts.skills, rules: opts.noRules ? [] : opts.rules, scripts: opts.noScripts ? [] : opts.scripts, docs: opts.noDocs ? [] : opts.docs };
  }

  return opts;
}
