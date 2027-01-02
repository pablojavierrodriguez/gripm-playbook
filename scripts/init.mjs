#!/usr/bin/env node

/**
 * Gripm Playbook Onboarding CLI
 *
 * Minimalist deterministic default: installs minimal AGENTS.md, headless verification
 * scripts (verify, audit:ux, audit:repo, check:loc, validate:commit), selected AI
 * harness adapter(s), and auto-detected stack packs. Opt in to extra modules directly.
 *
 * Usage:
 *   node scripts/init.mjs [options]      (or: npx @gripm/playbook init)
 *
 * Optional modules (opt-in):
 *   --board            Enable Gripm Board config + Tracked Mode (.gripm/config.json, backlog/tasks/, gate:qa)
 *   --sprints          Enable Scrum sprint templates (SPRINT_SPEC_TEMPLATE.md; default is Kanban)
 *   --roles            Install the full 7-role .agents/skills/ suite and 6 slash commands
 *   --ci               Generate .github/workflows/gripm-audit.yml (pablojavierrodriguez/gripm-playbook@v3 + SARIF)
 *
 * Environment & execution options:
 *   --harness <name>   antigravity | cursor | claude | copilot | windsurf | opencode | none (repeatable/comma-separated)
 *   --stack <name>     Stack pack, repeatable (auto-detected by default)
 *   --name <name>      Project name (default: package.json "name")
 *   --lang <code>      Project language: en | es (default: en)
 *   --repo <dir>       Target repository (default: cwd)
 *   --source <dir>     Local playbook directory to sync from (bypasses GitHub)
 *   --tag <ref>        Git ref to sync from (default: latest release tag, else main)
 *   --remote <o/r>     Upstream repository (default: pablojavierrodriguez/gripm-playbook)
 *   --force            Overwrite generated adapter and CI workflow files
 *   --yes, -y          Non-interactive: accept minimalist defaults, no prompts
 *   --list-harnesses   List the supported harnesses and exit
 *   --help, -h         Show usage
 *
 * Exit codes: 0 ok · 1 the install left protected or orphaned files · 2 fatal
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { isDirectEntrypoint } from './lib/cli-router.mjs';
import { c, printHeader, promptText, promptSelect, promptMultiSelect } from './lib/terminal.mjs';
import {
  LANGUAGE_LABELS,
  detectStacks, detectTechStack, getStackChoices, printHarnesses, printUsage,
} from './lib/adapters.mjs';
import { FALLBACK_STACKS, runPlaybookSync } from './sync-playbook.mjs';
import { readLock } from './lib/sync-classifier.mjs';
import { normalizeCommitLanguage } from './lib/tier-templates.mjs';
import {
  parametrizeAgentsMdFile, writeAdapters, writeBoardConfig, writeItemPool, addPlaybookScripts, writeCiWorkflow,
} from './lib/init-writers.mjs';
import { getPlaybookVersion } from './lib/hooks-manager.mjs';
import { hasCodeVerificationScript } from './lib/pyramid.mjs';
import {
  VALID_SCRIPTS, MINIMAL_SCRIPTS, VALID_RULES, VALID_TIERS, VALID_COMMIT_LANGUAGES,
  HARNESS_CHOICES, VALID_HARNESSES,
  loadCatalogFromManifest,
  resolveSelection, detectDefaultTier, resolveTierAndPreset,
  parseHarnessSelection, resolveDefaultHarnesses,
  applySelectionFlag,
} from './lib/selection.mjs';

const __filename = fileURLToPath(import.meta.url);
const languageLabel = (code) => LANGUAGE_LABELS[code];

const LANGUAGE_CHOICES = [
  { value: 'en', label: 'English' },
  { value: 'es', label: 'Spanish' },
];

const MODULE_CHOICES = [
  { value: 'board', label: 'board   - Gripm Board config (.gripm/config.json, backlog/tasks/, gate:qa)' },
  { value: 'sprints', label: 'sprints - Scrum sprint templates (SPRINT_SPEC_TEMPLATE.md; default is Kanban)' },
  { value: 'roles', label: 'roles   - Full 7-role .agents/skills/ suite and 6 slash commands' },
  { value: 'ci', label: 'ci      - GitHub Actions audit workflow (.github/workflows/gripm-audit.yml + SARIF)' },
];

function readJsonFile(file) {
  if (!fs.existsSync(file)) return null;
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return null; }
}

function dependenciesOf(pkg) {
  return { ...(pkg?.dependencies ?? {}), ...(pkg?.devDependencies ?? {}) };
}

function isLegacyFullMode(opts) {
  return Boolean(
    opts.mode ||
    opts.tier === 'standard' ||
    opts.tier === 'strict' ||
    (opts.presetImpliesTier && opts.preset !== 'lite' && opts.preset !== 'minimal'),
  );
}

async function collectAnswers(repo, opts) {
  const pkg = readJsonFile(path.join(repo, 'package.json'));
  const deps = dependenciesOf(pkg);
  const catalog = loadCatalogFromManifest();
  const existingLock = readLock(repo);
  const existingConfig = readJsonFile(path.join(repo, '.gripm', 'config.json'));
  const detectedTier = detectDefaultTier(repo, deps, existingLock, existingConfig);
  const tierPreset = resolveTierAndPreset({ tier: opts.tier, preset: opts.preset, detectedTier });
  const savedCommitLang = existingConfig?.commitLanguage || existingLock?.commitLanguage || null;

  const initialBoard = opts.board !== null ? opts.board : tierPreset.tier !== 'lite';
  const initialTier = (opts.tier || opts.presetImpliesTier)
    ? tierPreset.tier
    : (initialBoard ? 'standard' : tierPreset.tier);
  const initialSprints = Boolean(opts.sprints || opts.methodology === 'scrum');

  const answers = {
    projectName: opts.name || pkg?.name || path.basename(path.resolve(repo)),
    language: (opts.lang || existingConfig?.language || 'en').toLowerCase(),
    harnesses: opts.harnesses !== null ? [...opts.harnesses] : resolveDefaultHarnesses(existingLock),
    stacks: opts.stacks.length ? [...opts.stacks] : detectStacks(deps, repo),
    board: initialBoard,
    sprints: initialSprints,
    roles: Boolean(opts.roles),
    ci: Boolean(opts.ci),
    techStack: detectTechStack(deps),
    mode: opts.mode || 'quick',
    skills: opts.skills,
    rules: opts.noRules ? [] : opts.rules,
    scripts: opts.noScripts ? [] : opts.scripts,
    docs: opts.noDocs ? [] : opts.docs,
    tier: initialTier,
    preset: tierPreset.preset,
    commitLanguage: opts.commitLang || (opts.lang ? opts.lang.toLowerCase() : (savedCommitLang || 'en')),
    automation: opts.automation || 'automated',
    methodology: opts.methodology || (initialSprints ? 'scrum' : 'kanban'),
  };

  if (!opts.yes && process.stdin.isTTY) {
    // Step 1: Project name & language
    if (!opts.name) answers.projectName = await promptText('Project name', answers.projectName);
    if (!opts.lang) answers.language = await promptSelect('Language', LANGUAGE_CHOICES, answers.language);

    // Step 2: AI harness(es) & auto-detected stacks
    if (opts.harnesses === null) {
      answers.harnesses = await promptMultiSelect(
        'AI harnesses (or "none" for zero adapters)',
        HARNESS_CHOICES,
        answers.harnesses,
      );
    }
    if (!opts.stacks.length) {
      const detected = answers.stacks.length ? ` (auto-detected: ${answers.stacks.join(', ')})` : '';
      answers.stacks = await promptMultiSelect(`Stack packs${detected}`, getStackChoices(FALLBACK_STACKS), answers.stacks);
    }

    // Step 3: Optional modules (board, sprints, roles, ci)
    if (!opts.mode) {
      const defaultModules = [
        ...(answers.board ? ['board'] : []),
        ...(answers.sprints ? ['sprints'] : []),
        ...(answers.roles ? ['roles'] : []),
        ...(answers.ci ? ['ci'] : []),
      ];
      const chosen = await promptMultiSelect('Optional modules (Space to toggle, Enter for minimalist default)', MODULE_CHOICES, defaultModules);
      if (opts.board === null) answers.board = chosen.includes('board');
      if (!opts.sprints && !opts.methodology) answers.sprints = chosen.includes('sprints');
      if (!opts.roles) answers.roles = chosen.includes('roles');
      if (!opts.ci) answers.ci = chosen.includes('ci');
      if (!opts.tier && !opts.presetImpliesTier) {
        answers.tier = answers.board ? 'standard' : 'lite';
      }
      if (!opts.methodology) {
        answers.methodology = answers.sprints ? 'scrum' : 'kanban';
      }
    }
  }

  if (isLegacyFullMode(opts)) {
    const resolved = resolveSelection({
      mode: answers.mode,
      skills: answers.skills,
      rules: answers.rules,
      scripts: answers.scripts,
      docs: answers.docs,
      availableSkills: catalog.skills,
    });
    answers.skills = resolved.skills;
    answers.rules = resolved.rules;
    answers.scripts = resolved.scripts;
    answers.docs = resolved.docs;
  } else {
    answers.skills = answers.skills !== null
      ? answers.skills
      : (answers.roles ? [...catalog.skills] : []);
    answers.rules = answers.rules !== null
      ? answers.rules
      : (answers.roles ? [...VALID_RULES] : (answers.board || answers.tier !== 'lite' ? ['state-machine', 'git-workflow'] : []));
    answers.docs = answers.docs !== null
      ? answers.docs
      : (answers.sprints ? ['sprint-spec'] : []);
    answers.scripts = answers.scripts !== null
      ? answers.scripts
      : (answers.board || answers.tier !== 'lite' ? [...VALID_SCRIPTS] : [...MINIMAL_SCRIPTS]);
  }

  answers.commitLanguage = normalizeCommitLanguage(answers.commitLanguage, answers.tier, answers.language);
  return answers;
}

function validateAnswers(answers) {
  if (answers.mode !== 'quick' && answers.mode !== 'custom') {
    return `Unknown mode "${answers.mode}". Available: quick, custom`;
  }
  if (!VALID_TIERS.includes(answers.tier)) {
    return `Unknown tier "${answers.tier}". Available: ${VALID_TIERS.join(', ')}`;
  }
  if (!VALID_COMMIT_LANGUAGES.includes(answers.commitLanguage)) {
    return `Unknown commit language "${answers.commitLanguage}". Available: ${VALID_COMMIT_LANGUAGES.join(', ')}`;
  }
  const unknownHarness = answers.harnesses.filter((v) => !VALID_HARNESSES.includes(v));
  if (unknownHarness.length) {
    return `Unknown harness "${unknownHarness[0]}". Available: ${VALID_HARNESSES.join(', ')}, none`;
  }
  const unknownStack = answers.stacks.filter((v) => !Object.keys(FALLBACK_STACKS).includes(v));
  if (unknownStack.length) {
    return `Unknown stack pack "${unknownStack[0]}". Available: ${Object.keys(FALLBACK_STACKS).join(', ')}`;
  }
  if (!languageLabel(answers.language)) {
    return `Unknown language "${answers.language}". Available: ${Object.keys(LANGUAGE_LABELS).join(', ')}`;
  }
  return null;
}

export async function runInit(argv = []) {
  const opts = parseArgs(argv);

  if (opts.help) {
    printUsage(fs.readFileSync(__filename, 'utf8'));
    return;
  }
  if (opts.listHarnesses) {
    printHarnesses(c);
    return;
  }

  const repo = path.resolve(opts.repo);
  const deps = dependenciesOf(readJsonFile(path.join(repo, 'package.json')));
  const hasBoardOrTasks = Boolean(deps['@gripm/board'] || fs.existsSync(path.join(repo, 'backlog', 'tasks')));

  printHeader('Playbook Init');
  console.log(`  ${c.dim('➜')}  ${c.dim('Target:')}      ${repo}`);

  const answers = await collectAnswers(repo, opts);
  const invalid = validateAnswers(answers);
  if (invalid) {
    console.error(`\n  ${c.red('✖')}  ${invalid}\n`);
    process.exitCode = 2;
    return;
  }

  const enabledModules = [
    ...(answers.board ? ['board'] : []),
    ...(answers.sprints ? ['sprints'] : []),
    ...(answers.roles ? ['roles'] : []),
    ...(answers.ci ? ['ci'] : []),
  ];

  console.log(
    `  ${c.dim('➜')}  ${c.dim('Project:')}     ${answers.projectName}\n` +
    `  ${c.dim('➜')}  ${c.dim('Language:')}    ${languageLabel(answers.language)}\n` +
    `  ${c.dim('➜')}  ${c.dim('Tier:')}        ${answers.tier} (${answers.methodology})\n` +
    `  ${c.dim('➜')}  ${c.dim('Harnesses:')}   ${answers.harnesses.length ? answers.harnesses.join(', ') : '(none)'}\n` +
    `  ${c.dim('➜')}  ${c.dim('Stack packs:')} ${answers.stacks.length ? answers.stacks.join(', ') : '(core only)'}\n` +
    `  ${c.dim('➜')}  ${c.dim('Modules:')}     ${enabledModules.length ? enabledModules.join(', ') : '(minimalist default)'}\n` +
    `  ${c.dim('➜')}  ${c.dim('Scripts:')}     ${answers.scripts.length ? answers.scripts.join(', ') : '(none)'}\n`,
  );

  const syncDocs = answers.methodology === 'kanban'
    ? answers.docs.filter((d) => d !== 'sprint-spec')
    : answers.docs;

  await runPlaybookSync(repo, {
    source: opts.source, tag: opts.tag, remote: opts.remote,
    stacks: answers.stacks, initAgents: true, yes: opts.yes, force: opts.force,
    installScripts: opts.installScripts,
    tier: answers.tier, commitLanguage: answers.commitLanguage, harnesses: answers.harnesses,
    methodology: answers.methodology,
    ci: answers.ci,
    selection: { skills: answers.skills, rules: answers.rules, scripts: answers.scripts, docs: syncDocs },
  });

  if (!parametrizeAgentsMdFile(repo, answers)) return;

  writeAdapters(repo, answers, { ...opts, skipAntigravityAgents: true });
  if (answers.tier !== 'lite' || answers.board) {
    writeItemPool(repo);
  }
  addPlaybookScripts(repo, answers.scripts);
  if (answers.board || (hasBoardOrTasks && opts.board !== false)) {
    writeBoardConfig(repo, answers, opts);
  }
  if (answers.ci) {
    writeCiWorkflow(repo, opts);
  }

  const pkgAfter = readJsonFile(path.join(repo, 'package.json'));
  const pkgScripts = pkgAfter?.scripts || {};
  const hasLocalPlaybook = Boolean(
    pkgAfter?.dependencies?.['@gripm/playbook'] ||
    pkgAfter?.devDependencies?.['@gripm/playbook'] ||
    fs.existsSync(path.join(repo, 'node_modules', '.bin', 'playbook')),
  );
  const playbookVersion = getPlaybookVersion();
  const offlineTip = !hasLocalPlaybook
    ? `\n    ${c.dim('Tip:')} Install locally for instant offline runs: ${c.cyan(`npm i -D @gripm/playbook@${playbookVersion}`)}`
    : '';
  const hasValidateScript = ['validate', 'typecheck', 'lint', 'check'].some((k) => Boolean(pkgScripts[k]));
  const boardValidateTip = (answers.board || answers.tier !== 'lite') && !hasValidateScript
    ? `\n    ${c.yellow('Tip:')} Add a ${c.cyan('"typecheck"')} (or ${c.cyan('"validate"')} / ${c.cyan('"lint"')}) script in package.json so ${c.cyan('gate:qa')} can verify your code.`
    : '';
  const missingCodeScriptsTip = !hasCodeVerificationScript(pkgScripts)
    ? `\n    ${c.yellow('Warning:')} No ${c.cyan('"test"')}, ${c.cyan('"typecheck"')}, or ${c.cyan('"build"')} script detected in package.json. ${c.cyan('npm run verify')} and pre-push hooks will block as UNVERIFIED until you add one (or use ${c.cyan('--fast')} for static-only checks).`
    : '';

  const step2 = answers.tier === 'lite'
    ? `Run ${c.cyan('npm run verify')} (or ${c.cyan(`npx -y @gripm/playbook@${playbookVersion} verify`)}) to run headless quality checks without backlog paperwork.`
    : `Add the first item under ${c.cyan('backlog/tasks/')} and let your agent pick it up.`;

  console.log(`
  ${c.bold('Next steps')}
    ${c.dim('1.')}  Read ${c.cyan('AGENTS.md')}: it now describes your project, stack, tier (${answers.tier}) and language.
    ${c.dim('2.')}  ${step2}
    ${c.dim('3.')}  Opt in anytime with ${c.cyan('--board')}, ${c.cyan('--sprints')}, ${c.cyan('--roles')}, or ${c.cyan('--ci')}.${boardValidateTip}${missingCodeScriptsTip}${offlineTip}
`);
}

function parseArgs(argv) {
  const catalog = loadCatalogFromManifest();
  const opts = {
    repo: process.cwd(), source: null, tag: null, remote: undefined,
    stacks: [], rawHarnesses: [], harnesses: null, harnessesSpecified: false,
    name: null, lang: null, commitLang: null,
    board: null, sprints: false, roles: false, ci: false,
    force: false, yes: false, listHarnesses: false, help: false,
    installScripts: false, mode: null, skills: null, rules: null, scripts: null,
    docs: null, noRules: false, noScripts: false, noDocs: false,
    tier: null, preset: null, presetImpliesTier: false, automation: null, methodology: null,
  };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    const next = () => argv[++i];
    switch (arg) {
      case 'init': break;
      case '--repo': case '-r': opts.repo = path.resolve(next()); break;
      case '--source': case '--from': opts.source = path.resolve(next()); break;
      case '--tag': case '-t': opts.tag = next(); break;
      case '--remote': opts.remote = next(); break;
      case '--stack': case '-s': opts.stacks.push(next()); break;
      case '--harness':
      case '--harnesses': {
        const val = next();
        if (val === undefined) { console.error(`\n  ✖  Missing value for ${arg}\n`); process.exit(2); }
        opts.rawHarnesses.push(val);
        opts.harnessesSpecified = true;
        break;
      }
      case '--no-harness':
      case '--no-harnesses':
        opts.rawHarnesses.push('none');
        opts.harnessesSpecified = true;
        break;
      case '--name': opts.name = next(); break;
      case '--lang': case '-l': opts.lang = next(); break;
      case '--board': opts.board = true; break;
      case '--no-board': opts.board = false; break;
      case '--sprints': opts.sprints = true; break;
      case '--roles': opts.roles = true; break;
      case '--ci': opts.ci = true; break;
      // Legacy flags retained silently for 100% backwards compatibility
      case '--commit-lang': {
        const val = (next() || '').toLowerCase();
        if (!VALID_COMMIT_LANGUAGES.includes(val)) {
          console.error(`Unknown commit language "${val}". Available: ${VALID_COMMIT_LANGUAGES.join(', ')}`);
          process.exit(2);
        }
        opts.commitLang = val;
        break;
      }
      case '--mode': {
        const val = next();
        if (val !== 'quick' && val !== 'custom') {
          console.error(`Unknown mode "${val}". Available: quick, custom`);
          process.exit(2);
        }
        opts.mode = val;
        break;
      }
      case '--tier': {
        const val = (next() || '').toLowerCase();
        if (!VALID_TIERS.includes(val)) {
          console.error(`Unknown tier "${val}". Available: ${VALID_TIERS.join(', ')}`);
          process.exit(2);
        }
        opts.tier = val;
        break;
      }
      case '--methodology': {
        const val = (next() || '').toLowerCase();
        if (val !== 'kanban' && val !== 'scrum') {
          console.error(`Unknown methodology "${val}". Available: kanban, scrum`);
          process.exit(2);
        }
        opts.methodology = val;
        break;
      }
      case '--preset': {
        const val = (next() || '').toLowerCase();
        const validPresets = ['lite', 'standard', 'strict', 'pragmatic', 'minimal', 'full'];
        if (!validPresets.includes(val)) {
          console.error(`Unknown preset "${val}". Available: ${validPresets.join(', ')}`);
          process.exit(2);
        }
        opts.preset = val;
        opts.presetImpliesTier = val !== 'pragmatic';
        break;
      }
      case '--automation': {
        const val = next();
        if (val !== 'automated' && val !== 'manual') {
          console.error(`Unknown automation mode "${val}". Available: automated, manual`);
          process.exit(2);
        }
        opts.automation = val;
        break;
      }
      case '--skills': case '--scripts': case '--no-scripts': case '--docs': case '--no-docs':
      case '--rules': case '--no-rules':
        applySelectionFlag(arg, next, catalog, opts);
        break;
      case '--install-scripts': opts.installScripts = true; break;
      case '--force': case '-f': opts.force = true; break;
      case '--yes': case '-y': opts.yes = true; break;
      case '--list-harnesses': opts.listHarnesses = true; break;
      case '--help': case '-h': opts.help = true; break;
      default:
        console.error(`Unknown option: ${arg}`);
        process.exit(2);
    }
  }

  if (opts.harnessesSpecified) {
    try { opts.harnesses = parseHarnessSelection(opts.rawHarnesses); }
    catch (err) { console.error(`\n  ✖  ${err.message}\n`); process.exit(2); }
  }

  return opts;
}

if (isDirectEntrypoint(process.argv[1], __filename)) {
  runInit(process.argv.slice(2)).catch((err) => {
    console.error('Fatal:', err.message);
    process.exit(2);
  });
}
