#!/usr/bin/env node

/**
 * Gripm Playbook Synchronizer
 *
 * Installs or updates the canonical framework layer (rules, core skills, tooling)
 * into any project, without touching the project layer (AGENTS.md, backlog, code).
 *
 * Architecture principle: Separation of Layers
 * - Framework layer (synced):   .agents/**, scripts/**, docs/sprints/**
 * - Project layer (preserved):  AGENTS.md, docs/BACKLOG.md, application code
 *
 * Usage:
 *   node scripts/sync-playbook.mjs [options]
 *
 * Options:
 *   --repo <dir>       Target repository (default: cwd)
 *   --source <dir>     Local playbook directory to sync from (bypasses GitHub)
 *   --tag <ref>        Git ref to sync from (default: latest release tag, else main)
 *   --remote <o/r>     Upstream repository (default: pablojavierrodriguez/gripm-playbook)
 *   --stack <name>     Also install an optional stack pack (repeatable)
 *   --skills <list>    Agent roles to install (comma-separated, all, or none)
 *   --scripts <list>   Scripts in package.json (comma-separated, all, or none)
 *   --no-scripts       Skip package.json scripts injection
 *   --docs <list>      Documentation templates to install (comma-separated, all, or none)
 *   --no-docs          Skip documentation templates
 *   --list-stacks      List available stack packs and exit
 *   --init-agents      Create AGENTS.md from the template when absent
 *   --adopt            Keep every differing file as-is and record it as baseline
 *   --dry-run          Report what would change, write nothing
 *   --force            Overwrite customised files
 *   --no-history       Skip the upstream provenance lookup
 *   --yes              Never prompt
 *   --no-manifest      Do not write the lockfile
 *   --help             Show usage
 *
 * Exit codes: 0 ok · 1 protected files or orphans present · 2 fatal
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { isDirectEntrypoint, routeCli } from './lib/cli-router.mjs';
import { c, promptConfirm, printSyncSummary } from './lib/terminal.mjs';
import { HISTORY_BUDGET, makeBudget, fetchRemoteFile, resolveRef, findCanonicalProvenance } from './lib/provenance.mjs';
import {
  CANONICAL_LOCK_PATH, FALLBACK_STACKS, sha256, classifyLocalFile,
  findOrphanedFiles, pruneOrphanedFiles, pruneLegacyScripts, readLock, writeLockFile, planFiles,
} from './lib/sync-classifier.mjs';
import {
  loadCatalogFromManifest, resolveSyncSelection, applySelectionFlag, parseHarnessSelection,
} from './lib/selection.mjs';
import { syncHarnessCommands, syncAntigravityAgents } from './lib/commands-plugin.mjs';

const __filename = fileURLToPath(import.meta.url);

const DEFAULT_REMOTE = 'pablojavierrodriguez/gripm-playbook';
const MANIFEST_PATH = '.playbook-manifest.json';

export { FALLBACK_STACKS, findCanonicalProvenance, classifyLocalFile, findOrphanedFiles };

/**
 * Fallback used only when the remote manifest cannot be fetched.
 * Kept in sync with the manifest by scripts/validate-repo.mjs.
 */
export const FALLBACK_CORE_FILES = [
  '.agents/TEAM_PLAYBOOK.md',
  '.agents/STATE_MACHINE.md',
  '.agents/rules/git-workflow.md',
  '.agents/skills/pm-orchestrator/SKILL.md',
  '.agents/skills/pm-orchestrator/references/prd-lean-template.md',
  '.agents/skills/pm-orchestrator/references/pre-mortem-matrix.md',
  '.agents/skills/pm-orchestrator/references/adr-template.md',
  '.agents/skills/market-researcher/SKILL.md',
  '.agents/skills/market-researcher/references/opportunity-tree-jtbd.md',
  '.agents/skills/product-designer/SKILL.md',
  '.agents/skills/principal-engineer/SKILL.md',
  '.agents/skills/principal-engineer/references/oxlint-anti-slop.md',
  '.agents/skills/qa-auditor/SKILL.md',
  '.agents/skills/code-level-ux-auditor/SKILL.md',
  '.agents/skills/release-management/SKILL.md',
  '.agents/workflows/discover.md',
  '.agents/workflows/refine.md',
  '.agents/workflows/audit-ux.md',
  '.agents/workflows/audit-health.md',
  '.agents/workflows/qa-blind.md',
  '.agents/workflows/ship.md',
  'scripts/audit-ux-code.cjs',
  'scripts/gate-qa.mjs',
  'scripts/gate-review-items.mjs',
  'scripts/check-loc.mjs',
  'scripts/audit-engine.mjs',
  'scripts/validate-commit-msg.mjs',
  'scripts/ux-rules.json',
  'scripts/sync-playbook.mjs',
  'scripts/init.mjs',
  'scripts/lib/frontmatter.mjs',
  'scripts/lib/terminal.mjs',
  'scripts/lib/adapters.mjs',
  'scripts/lib/antigravity-agents.mjs',
  'scripts/lib/antigravity-plugin.mjs',
  'scripts/lib/harness-templates.mjs',
  'scripts/lib/tier-templates.mjs',
  'scripts/lib/init-writers.mjs',
  'scripts/lib/pyramid.mjs',
  'scripts/lib/task-inspection.mjs',
  'scripts/lib/anti-slop.mjs',
  'scripts/lib/diff-verify.mjs',
  'scripts/lib/provenance.mjs',
  'scripts/lib/sync-classifier.mjs',
  'scripts/lib/cli-router.mjs',
  'scripts/lib/selection.mjs',
  'scripts/lib/commands-plugin.mjs',
  'scripts/lib/ux-catalog.cjs',
  'scripts/lib/ux-expressions.cjs',
  'scripts/lib/ux-jsx-parser.cjs',
  'scripts/lib/ux-profiles.cjs',
  'scripts/lib/physical-hit-test.mjs',
  'scripts/lib/error-catalog.mjs',
  'scripts/lib/drift-detector.mjs',
  'scripts/lib/release-config.mjs',
  'scripts/explain.mjs',
  'scripts/extract-release-notes.mjs',
  'scripts/release-audit.mjs',
  'scripts/hooks.mjs',
  'scripts/lib/hooks-manager.mjs',
  'scripts/audit-harness.mjs',
  'scripts/lib/harness-auditor.mjs',
  'templates/ci-release-template.yml',
  'docs/sprints/SPRINT_SPEC_TEMPLATE.md',
  'docs/DOMAIN_TEMPLATE.md',
];

async function loadManifest(remote, ref, sourceDir = null) {
  const content = await fetchRemoteFile(remote, ref, MANIFEST_PATH, sourceDir);
  if (!content) return null;
  try {
    const manifest = JSON.parse(content);
    return (manifest.core && Array.isArray(manifest.core)) ? manifest : null;
  } catch {
    return null;
  }
}

function printBanner(targetRepo, remote, ref, pinned, stacks) {
  const upstreamDisplay = `${remote}@${ref}${pinned ? '' : ' (unpinned)'}`;
  const stackDisplay = stacks.length ? stacks.join(', ') : '(core only)';
  console.log(`\n  ${c.bold('gripm')} ${c.dim('· Playbook Sync')}\n\n  ${c.dim('➜')}  ${c.dim('Target:')}       ${path.resolve(targetRepo)}\n  ${c.dim('➜')}  ${c.dim('Upstream:')}     ${c.cyan(upstreamDisplay)}\n  ${c.dim('➜')}  ${c.dim('Stack packs:')}  ${stackDisplay}\n`);
}

export async function runPlaybookSync(targetRepo = process.cwd(), options = {}) {
  const packageBundleRoot = path.resolve(path.dirname(__filename), '..');
  const targetDir = path.resolve(targetRepo);
  const hasLocalPackageBundle = fs.existsSync(path.join(packageBundleRoot, MANIFEST_PATH));
  const shouldDefaultToLocalBundle =
    !options.source && !options.remote && hasLocalPackageBundle && targetDir !== packageBundleRoot;

  const isLocalSource =
    !!options.source ||
    shouldDefaultToLocalBundle ||
    (options.remote && fs.existsSync(options.remote) && fs.statSync(options.remote).isDirectory());
  const localSourceDir = options.source
    ? path.resolve(options.source)
    : shouldDefaultToLocalBundle
      ? packageBundleRoot
      : isLocalSource ? path.resolve(options.remote) : null;
  const remote = localSourceDir || options.remote || DEFAULT_REMOTE;
  const requestedRef = options.tag || options.branch;
  const stacks = options.stacks || [];
  const isDryRun = !!options.dryRun;
  const force = !!options.force;
  const assumeYes = !!options.yes;
  const writeManifest = options.manifest !== false;

  const { ref, pinned } = localSourceDir
    ? { ref: 'local', pinned: true }
    : await resolveRef(remote, requestedRef);

  printBanner(targetRepo, remote, ref, pinned, stacks);

  const manifest = await loadManifest(remote, ref, localSourceDir);
  if (!manifest) {
    console.log(`  ${c.yellow('▲')}  ${c.yellow('Could not read the remote manifest; falling back to the built-in core list.')}\n`);
  }

  const lock = readLock(targetRepo);
  const catalog = loadCatalogFromManifest(manifest || localSourceDir || packageBundleRoot);
  const activeSelection = resolveSyncSelection(options.selection, lock.selection, catalog.skills);

  let isPlaybookSourceRepo = false;
  try {
    const pkgPath = path.join(targetDir, 'package.json');
    isPlaybookSourceRepo = fs.existsSync(pkgPath) && JSON.parse(fs.readFileSync(pkgPath, 'utf8')).name === '@gripm/playbook';
  } catch {}

  const isConsumerPackage = !isPlaybookSourceRepo && !options.installScripts;
  const resolvedMethodology = options.methodology || lock.methodology || null;
  const { files: plannedFiles, stackSource, unknown } = planFiles(
    manifest, stacks, FALLBACK_CORE_FILES, FALLBACK_STACKS,
    { packageMode: isConsumerPackage, selection: activeSelection, ci: options.ci }
  );
  const files = resolvedMethodology === 'kanban'
    ? plannedFiles.filter((f) => f !== 'docs/sprints/SPRINT_SPEC_TEMPLATE.md')
    : plannedFiles;

  for (const name of unknown) {
    console.error(`  ${c.red('✖')}  ${c.red(`Unknown stack pack "${name}". Available: ${Object.keys(stackSource).join(', ')}`)}`);
  }
  if (unknown.length) process.exitCode = 1;

  const nextLockFiles = {};
  const nextCustomizations = new Set(lock.customizations);

  const adopt = !!options.adopt;
  const checkHistory = options.history !== false;
  const budget = makeBudget(HISTORY_BUDGET);

  const stats = { created: 0, updated: 0, unchanged: 0, adopted: 0, protected: 0, recognizedCanonical: 0, missingUpstream: 0 };
  const protectedFiles = [];
  const workflowContents = new Map();
  const backupRoot = path.join(targetRepo, '.gripm', 'backups');

  for (const relativePath of files) {
    let remoteContent;
    try {
      remoteContent = await fetchRemoteFile(remote, ref, relativePath, localSourceDir);
    } catch (err) {
      console.error(`  ${c.red('✖')} ${c.red('error'.padEnd(10))} ${relativePath}: ${err.message}`);
      stats.missingUpstream += 1;
      continue;
    }

    if (remoteContent === null) {
      console.error(`  ${c.yellow('▲')} ${c.yellow('upstream'.padEnd(10))} ${relativePath} not found at ${ref}`);
      stats.missingUpstream += 1;
      continue;
    }

    if (relativePath.startsWith('.agents/workflows/')) workflowContents.set(relativePath, remoteContent);

    const remoteHash = sha256(remoteContent);
    const targetFile = path.join(targetRepo, relativePath);
    const exists = fs.existsSync(targetFile);

    if (!exists) {
      if (!isDryRun) {
        fs.mkdirSync(path.dirname(targetFile), { recursive: true });
        fs.writeFileSync(targetFile, remoteContent, 'utf8');
      }
      console.log(`  ${c.green('✔')} ${c.green('created'.padEnd(10))} ${relativePath}`);
      stats.created += 1;
      nextLockFiles[relativePath] = remoteHash;
      continue;
    }

    const localContent = fs.readFileSync(targetFile, 'utf8');
    const localHash = sha256(localContent);

    if (localHash === remoteHash) {
      console.log(`  ${c.dim('•')} ${c.dim('unchanged'.padEnd(10))} ${relativePath}`);
      stats.unchanged += 1;
      nextLockFiles[relativePath] = localHash;
      continue;
    }

    let classification = classifyLocalFile({
      localHash,
      knownHash: lock.files[relativePath],
      wasCustomization: lock.customizations.includes(relativePath),
    });

    if (adopt && classification !== 'managed' && !force) {
      nextLockFiles[relativePath] = localHash;
      nextCustomizations.delete(relativePath);
      console.log(`  ${c.cyan('✔')} ${c.cyan('adopted'.padEnd(10))} ${relativePath} ${c.dim('(local content recorded as the baseline)')}`);
      stats.adopted += 1;
      continue;
    }

    let provenance = null;
    if (classification === 'unknown' && checkHistory && !localSourceDir && !force) {
      provenance = await findCanonicalProvenance(remote, relativePath, localContent, budget);
      if (provenance.status === 'canonical') {
        classification = 'managed';
        stats.recognizedCanonical += 1;
      } else {
        classification = 'customization';
      }
    } else if (classification === 'unknown') {
      classification = 'customization';
    }

    if (classification === 'customization' && !force) {
      protectedFiles.push(relativePath);
      nextCustomizations.add(relativePath);
      nextLockFiles[relativePath] = localHash;

      const detail = provenance?.reason || (provenance?.status === 'custom' ? 'no published revision matches' : 'local edits');
      console.log(`  ${c.yellow('▲')} ${c.yellow('protected'.padEnd(10))} ${relativePath} ${c.dim(`(${detail} - tracked as a customization)`)}`);
      stats.protected += 1;
      continue;
    }

    if (!assumeYes && !isDryRun && !force) {
      const ok = await promptConfirm(`Overwrite locally modified ${relativePath}?`);
      if (!ok) {
        protectedFiles.push(relativePath);
        nextCustomizations.add(relativePath);
        nextLockFiles[relativePath] = localHash;
        console.log(`  ${c.yellow('▲')} ${c.yellow('protected'.padEnd(10))} ${relativePath} ${c.dim('(skipped by user)')}`);
        stats.protected += 1;
        continue;
      }
    }

    if (!isDryRun) {
      const backupDir = path.join(backupRoot, ref.replace(/[^\w.-]+/g, '_'), relativePath);
      fs.mkdirSync(path.dirname(backupDir), { recursive: true });
      fs.writeFileSync(backupDir, localContent, 'utf8');
      fs.writeFileSync(targetFile, remoteContent, 'utf8');
    }

    nextCustomizations.delete(relativePath);

    const note = provenance?.status === 'canonical' ? ' (recognized as an older canonical revision)' : (classification === 'customization' ? ' (local edits backed up)' : '');

    console.log(`  ${c.cyan('✔')} ${c.cyan('updated'.padEnd(10))} ${relativePath}${note ? c.dim(note) : ''}`);
    stats.updated += 1;
    nextLockFiles[relativePath] = remoteHash;
  }

  const agentsMdPath = path.join(targetRepo, 'AGENTS.md');
  if (fs.existsSync(agentsMdPath)) {
    console.log(`  ${c.dim('•')} ${c.dim('preserved'.padEnd(10))} AGENTS.md ${c.dim('(project-specific config left untouched)')}`);
  } else if (options.initAgents) {
    try {
      const template = await fetchRemoteFile(remote, ref, 'AGENTS.md', localSourceDir);
      if (template && !isDryRun) {
        fs.writeFileSync(agentsMdPath, template, 'utf8');
        console.log(`  ${c.green('✔')} ${c.green('created'.padEnd(10))} AGENTS.md ${c.dim('(base template - customize it with your stack)')}`);
        stats.created += 1;
      }
    } catch {
      console.error(`  ${c.yellow('▲')}  ${c.yellow('Could not fetch the AGENTS.md template.')}`);
    }
  } else {
    console.log(`  ${c.dim('ℹ')} ${c.dim('skipped'.padEnd(10))} AGENTS.md not found and --init-agents was not passed.`);
  }

  const resolvedHarnesses = Array.isArray(options.harnesses)
    ? options.harnesses
    : Array.isArray(lock.harnesses)
      ? lock.harnesses
      : null;

  const resolvedTier = options.tier || lock.tier || 'standard';
  const resolvedCommitLanguage = options.commitLanguage || lock.commitLanguage || 'en';

  const shouldSyncRoleArtifacts = !Array.isArray(activeSelection.skills) || activeSelection.skills.length > 0;
  const syncedAgentPaths = shouldSyncRoleArtifacts
    ? syncAntigravityAgents({
        targetRepo, harnesses: resolvedHarnesses, tier: resolvedTier, commitLanguage: resolvedCommitLanguage,
        lockFiles: lock.files, nextLockFiles, nextCustomizations, protectedFiles, stats, dryRun: isDryRun, force, c,
      })
    : [];

  if (shouldSyncRoleArtifacts) {
    syncHarnessCommands({
      targetRepo, harnesses: resolvedHarnesses, workflowContents, sourceDir: localSourceDir,
      lockFiles: lock.files, nextLockFiles, nextCustomizations, protectedFiles, stats, dryRun: isDryRun, force, c,
    });
  }

  const rawOrphans = isDryRun ? [] : findOrphanedFiles(targetRepo, [...files, ...syncedAgentPaths], lock.files);
  let orphans = rawOrphans;
  if (!isDryRun && rawOrphans.length) {
    const { pruned, kept } = pruneOrphanedFiles(targetRepo, rawOrphans, nextCustomizations, lock.files);
    if (pruned.length) {
      console.log(`  ${c.green('✔')} ${c.green('pruned'.padEnd(10))} ${pruned.length} obsolete file(s): ${pruned.join(', ')}`);
    }
    orphans = kept;
  }

  if (isConsumerPackage && !isDryRun) {
    const scriptsSource = localSourceDir || packageBundleRoot;
    const cleaned = pruneLegacyScripts(targetRepo, lock.files, nextCustomizations, scriptsSource);
    if (cleaned.length) {
      console.log(`  ${c.green('✔')} ${c.green('cleaned'.padEnd(10))} ${cleaned.length} legacy script(s) from scripts/ (running via package)`);
    }
  }

  if (writeManifest && !isDryRun && !unknown.length) {
    writeLockFile(targetRepo, {
      remote, ref, manifest, sourceDir: localSourceDir,
      resolvedTier: options.tier || lock.tier || null,
      resolvedCommitLanguage: options.commitLanguage || lock.commitLanguage || null,
      resolvedMethodology,
      resolvedHarnesses, stacks, activeSelection, nextLockFiles, nextCustomizations,
    });
    console.log(`  ${c.green('✔')} ${c.green('lockfile'.padEnd(10))} ${CANONICAL_LOCK_PATH} ${c.dim(`(${Object.keys(nextLockFiles).length} files, ${nextCustomizations.size} customizations)`)}`);
  }

  printSyncSummary({
    stats, protectedFiles, orphans, ref, isDryRun,
    budgetRemaining: budget.remaining, historyBudget: HISTORY_BUDGET,
  });

  return { ...stats, protectedFiles, orphans, ref, manifestFound: !!manifest };
}

async function listStacks(remote, sourceDir = null) {
  const { ref } = sourceDir ? { ref: 'local' } : await resolveRef(remote);
  const manifest = await loadManifest(remote, ref, sourceDir);
  const source = manifest && manifest.stacks ? manifest.stacks : FALLBACK_STACKS;
  console.log(`\n  ${c.bold('gripm')} ${c.dim('· Playbook Stack Packs')}\n\n  ${c.dim('➜')}  ${c.dim('Upstream:')}  ${c.cyan(`${remote}@${ref}`)}\n`);
  for (const [name, pack] of Object.entries(source)) {
    const packFiles = Array.isArray(pack) ? pack : pack?.files ?? [];
    const skills = packFiles.filter((f) => f.endsWith('SKILL.md')).map((f) => path.basename(path.dirname(f)));
    console.log(`  • ${c.bold(name.padEnd(10))} ${skills.join(', ') || c.dim('(no skills)')}`);
  }
  console.log(`\n  ${c.dim('Install with:')}  playbook sync --stack <name>\n  ${c.dim('Core only:')}     playbook sync\n`);
}

function parseArgs(argv) {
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
function printUsage() {
  console.log(fs.readFileSync(__filename, 'utf8').split('*/')[0].replace(/^\/\*\*?/, '').replace(/^ \* ?/gm, ''));
}

if (isDirectEntrypoint(process.argv[1], __filename)) {
  const [subcommand, ...rest] = process.argv.slice(2);
  routeCli(subcommand, rest, (args) => {
    const opts = parseArgs(args);
    if (opts.help) {
      printUsage();
    } else if (opts.listStacks) {
      // --list-stacks keeps its historical remote behaviour; auto-detect arms only sync/init.
      listStacks(opts.remote || DEFAULT_REMOTE, opts.source).catch((err) => { console.error('Fatal:', err.message); process.exit(2); });
    } else {
      runPlaybookSync(opts.repo, opts).catch((err) => { console.error('Fatal:', err.message); process.exit(2); });
    }
  });
}
