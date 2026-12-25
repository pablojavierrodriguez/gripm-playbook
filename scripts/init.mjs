#!/usr/bin/env node

/**
 * Gripm Playbook Onboarding CLI
 *
 * One wizard that installs the framework and generates the native instruction
 * files of each supported AI harness (Antigravity, Cursor, Claude Code, VS Code Copilot, Windsurf, OpenCode),
 * with the project name, stack and language already resolved.
 *
 * Usage:
 *   node scripts/init.mjs [options]      (or: npx @gripm/playbook init)
 *
 * Options:
 *   --repo <dir>       Target repository (default: cwd)
 *   --source <dir>     Local playbook directory to sync from (bypasses GitHub)
 *   --tag <ref>        Git ref to sync from (default: latest release tag, else main)
 *   --remote <o/r>     Upstream repository (default: pablojavierrodriguez/gripm-playbook)
 *   --stack <name>     Stack pack, repeatable. Skips the stack question.
 *   --harness <name>   antigravity | cursor | claude | copilot | windsurf | opencode | none (repeatable/comma-separated; alias: vscode-copilot)
 *   --harnesses <list> Comma-separated harnesses, all, or none (omitted defaults to lockfile or antigravity)
 *   --no-harness       Skip all harness adapters (same as --harnesses none; persists harnesses: [])
 *   --name <name>        Project name (default: package.json "name")
 *   --lang <code>        Project language: en | es (default: en)
 *   --commit-lang <code|any>  Commit language: en | es | bilingual | any (default: lang; strict forces en)
 *   --tier <level>       Governance tier: lite | standard | strict (smart default: lite standalone, standard with board/tasks)
 *   --methodology <m>    Delivery methodology: kanban | scrum (kanban omits sprint templates)
 *   --preset <value>     Tier/audit preset: lite | standard | strict | pragmatic | minimal | full
 *   --mode <name>        quick | custom (default: prompt, or quick with --yes)
 *   --skills <list>    Agent roles to install: comma-separated, all, or none
 *   --scripts <list>   package.json scripts to inject: comma-separated, all, or none
 *   --no-scripts       Skip package.json scripts injection
 *   --docs <list>      Documentation templates to install: comma-separated, all, or none
 *   --no-docs          Skip documentation templates
 *   --install-scripts  Copy internal framework scripts into target repo scripts/
 *   --board            Configure the Gripm Board (.gripm/config.json) (default: false in lite, true in standard/strict)
 *   --no-board         Skip the Gripm Board configuration
 *   --force            Overwrite generated adapter files (CLAUDE.md, .claude/agents/*.md, .cursor/rules, .github/copilot-instructions.md, .windsurf/rules/playbook.md); opencode.json merges non-destructively when valid JSON.
 *   --yes, -y          Non-interactive: accept every default, no prompts
 *   --list-harnesses   List the supported harnesses and exit
 *   --help, -h         Show usage
 *
 * Exit codes: 0 ok · 1 the install left protected or orphaned files · 2 fatal
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { isDirectEntrypoint } from './lib/cli-router.mjs';
import { c, printHeader, promptText, promptConfirm, promptSelect, promptMultiSelect } from './lib/terminal.mjs';
import {
  LANGUAGE_LABELS,
  detectStacks, detectTechStack, getStackChoices, printHarnesses, printUsage,
} from './lib/adapters.mjs';
import { FALLBACK_STACKS, runPlaybookSync } from './sync-playbook.mjs';
import { readLock } from './lib/sync-classifier.mjs';
import { normalizeCommitLanguage } from './lib/tier-templates.mjs';
import {
  parametrizeAgentsMdFile, writeAdapters, writeBoardConfig, writeItemPool, addPlaybookScripts,
} from './lib/init-writers.mjs';
import {
  MODE_CHOICES, VALID_SCRIPTS, VALID_DOCS, VALID_RULES, VALID_TIERS, VALID_COMMIT_LANGUAGES,
  HARNESS_CHOICES, VALID_HARNESSES,
  loadCatalogFromManifest,
  getSkillChoices, getScriptChoices, getDocChoices, getRuleChoices,
  TIER_CHOICES, COMMIT_LANGUAGE_CHOICES, PRESET_CHOICES, AUTOMATION_CHOICES,
  resolveSelection, detectDefaultTier, resolveTierAndPreset,
  parseHarnessSelection, resolveDefaultHarnesses,
  applySelectionFlag,
} from './lib/selection.mjs';
const __filename = fileURLToPath(import.meta.url);

/** Human label of a project language code, e.g. `es` -> `Spanish`. */
const languageLabel = (code) => LANGUAGE_LABELS[code];

const LANGUAGE_CHOICES = [
  { value: 'en', label: 'English' },
  { value: 'es', label: 'Spanish' },
];

function readJsonFile(file) {
  if (!fs.existsSync(file)) return null;
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return null;
  }
}

function readPackageJson(repo) {
  return readJsonFile(path.join(repo, 'package.json'));
}

function dependenciesOf(pkg) {
  return { ...(pkg?.dependencies ?? {}), ...(pkg?.devDependencies ?? {}) };
}

async function collectAnswers(repo, opts) {
  const pkg = readPackageJson(repo);
  const deps = dependenciesOf(pkg);
  const catalog = loadCatalogFromManifest();
  const existingLock = readLock(repo);
  const existingConfig = readJsonFile(path.join(repo, '.gripm', 'config.json'));
  const detectedTier = detectDefaultTier(repo, deps, existingLock, existingConfig);
  const tierPreset = resolveTierAndPreset({ tier: opts.tier, preset: opts.preset, detectedTier });
  const savedCommitLang = existingConfig?.commitLanguage || existingLock?.commitLanguage || null;

  const answers = {
    projectName: opts.name || pkg?.name || path.basename(path.resolve(repo)),
    language: (opts.lang || existingConfig?.language || 'en').toLowerCase(),
    harnesses: opts.harnesses !== null ? [...opts.harnesses] : resolveDefaultHarnesses(existingLock),
    stacks: opts.stacks.length ? [...opts.stacks] : detectStacks(deps, repo),
    board: opts.board === null ? tierPreset.tier !== 'lite' : opts.board,
    techStack: detectTechStack(deps),
    mode: opts.mode || (opts.yes || !process.stdin.isTTY ? 'quick' : null),
    skills: opts.skills,
    rules: opts.noRules ? [] : opts.rules,
    scripts: opts.noScripts ? [] : opts.scripts,
    docs: opts.noDocs ? [] : opts.docs,
    tier: tierPreset.tier,
    preset: tierPreset.preset,
    commitLanguage: opts.commitLang || (opts.lang ? opts.lang.toLowerCase() : (savedCommitLang || 'en')),
    automation: opts.automation || 'automated',
  };

  const isInteractive = !opts.yes && process.stdin.isTTY;

  if (isInteractive) {
    if (!opts.name) answers.projectName = await promptText('Project name', answers.projectName);
    if (!opts.lang) answers.language = await promptSelect('Language', LANGUAGE_CHOICES, answers.language);
    if (!opts.tier && !opts.presetImpliesTier) {
      answers.tier = await promptSelect('Governance tier', TIER_CHOICES, answers.tier);
      if (!opts.preset) answers.preset = answers.tier === 'strict' ? 'strict' : 'pragmatic';
      if (opts.board === null) answers.board = answers.tier !== 'lite';
    }
    if (answers.tier !== 'strict' && !opts.commitLang) {
      const defaultCommitLang = opts.lang ? answers.language : (savedCommitLang || answers.language);
      answers.commitLanguage = await promptSelect('Commit message language', COMMIT_LANGUAGE_CHOICES, defaultCommitLang);
    }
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

    if (!answers.mode) {
      answers.mode = await promptSelect('Installation mode', MODE_CHOICES, 'quick');
    }

    if (answers.mode === 'custom') {
      if (answers.skills === null) {
        answers.skills = await promptMultiSelect(
          'Agent roles (.agents/skills/)',
          getSkillChoices(catalog.skills),
          catalog.skills
        );
        if (!answers.skills.includes('pm-orchestrator') || !answers.skills.includes('qa-auditor')) {
          console.log(`  ${c.yellow('▲')} ${c.yellow('Warning:')} Deselecting pm-orchestrator or qa-auditor may affect playbook governance.`);
        }
      }

      if (answers.rules === null && !opts.noRules) {
        answers.rules = await promptMultiSelect(
          'Governance rules (.agents/)',
          getRuleChoices(),
          VALID_RULES
        );
      }

      if (answers.scripts === null && !opts.noScripts) {
        answers.scripts = await promptMultiSelect(
          'Scripts to inject in package.json',
          getScriptChoices(),
          VALID_SCRIPTS
        );
      }

      if (answers.docs === null && !opts.noDocs) {
        answers.docs = await promptMultiSelect(
          'Documentation templates (docs/)',
          getDocChoices(),
          VALID_DOCS
        );
      }

      if (!opts.preset) {
        answers.preset = await promptSelect('Audit rigor preset', PRESET_CHOICES, answers.preset);
      }

      if (!opts.automation) {
        answers.automation = await promptSelect('Delivery automation mode', AUTOMATION_CHOICES, answers.automation);
      }
    }

    if (opts.board === null) {
      answers.board = await promptConfirm('Configure the Gripm Board (.gripm/config.json)', answers.board);
    }
  }

  const resolved = resolveSelection({
    mode: answers.mode || 'quick',
    skills: answers.skills,
    rules: answers.rules,
    scripts: answers.scripts,
    docs: answers.docs,
    availableSkills: catalog.skills,
  });
  answers.mode = answers.mode || 'quick';
  answers.skills = resolved.skills;
  answers.rules = resolved.rules;
  answers.scripts = resolved.scripts;
  answers.docs = resolved.docs;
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
  const unknownHarness = answers.harnesses.filter(
    (value) => !VALID_HARNESSES.includes(value),
  );
  if (unknownHarness.length) {
    return `Unknown harness "${unknownHarness[0]}". Available: ${VALID_HARNESSES.join(', ')}, none`;
  }

  const unknownStack = answers.stacks.filter((value) => !Object.keys(FALLBACK_STACKS).includes(value));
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
  const pkg = readPackageJson(repo);
  const deps = dependenciesOf(pkg);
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

  console.log(`  ${c.dim('➜')}  ${c.dim('Project:')}     ${answers.projectName}\n  ${c.dim('➜')}  ${c.dim('Language:')}     ${languageLabel(answers.language)}\n  ${c.dim('➜')}  ${c.dim('Tier:')}         ${answers.tier}\n  ${c.dim('➜')}  ${c.dim('Commit lang:')}  ${answers.commitLanguage}\n  ${c.dim('➜')}  ${c.dim('Harnesses:')}    ${answers.harnesses.length ? answers.harnesses.join(', ') : '(none)'}\n  ${c.dim('➜')}  ${c.dim('Stack packs:')}  ${answers.stacks.length ? answers.stacks.join(', ') : '(core only)'}\n  ${c.dim('➜')}  ${c.dim('Mode:')}         ${answers.mode}\n  ${c.dim('➜')}  ${c.dim('Skills:')}       ${answers.skills.length ? answers.skills.join(', ') : '(none)'}\n  ${c.dim('➜')}  ${c.dim('Rules:')}        ${answers.rules.length ? answers.rules.join(', ') : '(none)'}\n  ${c.dim('➜')}  ${c.dim('Scripts:')}      ${answers.scripts.length ? answers.scripts.join(', ') : '(none)'}\n  ${c.dim('➜')}  ${c.dim('Docs:')}         ${answers.docs.length ? answers.docs.join(', ') : '(none)'}\n  ${c.dim('➜')}  ${c.dim('Preset:')}       ${answers.preset}\n  ${c.dim('➜')}  ${c.dim('Automation:')}   ${answers.automation}\n  ${c.dim('➜')}  ${c.dim('Gripm Board:')}  ${answers.board ? 'yes' : 'no'}\n`);

  const syncDocs = opts.methodology === 'kanban'
    ? answers.docs.filter((d) => d !== 'sprint-spec')
    : answers.docs;

  await runPlaybookSync(repo, {
    source: opts.source, tag: opts.tag, remote: opts.remote,
    stacks: answers.stacks, initAgents: true, yes: opts.yes, force: opts.force,
    installScripts: opts.installScripts,
    tier: answers.tier, commitLanguage: answers.commitLanguage, harnesses: answers.harnesses,
    methodology: opts.methodology || null,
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

  const step2 = answers.tier === 'lite'
    ? `Run ${c.cyan('npx -y @gripm/playbook verify')} (or ${c.cyan('npx -y @gripm/playbook audit')}) to run headless quality checks without backlog paperwork.`
    : `Add the first item under ${c.cyan('backlog/tasks/')} and let your agent pick it up.`;

  console.log(`
  ${c.bold('Next steps')}
    ${c.dim('1.')}  Read ${c.cyan('AGENTS.md')}: it now describes your project, stack, tier (${answers.tier}) and language.
    ${c.dim('2.')}  ${step2}
    ${c.dim('3.')}  Re-run this wizard any time: it is idempotent and never overwrites what a human wrote.
`);
}

function parseArgs(argv) {
  const catalog = loadCatalogFromManifest();
  const opts = {
    repo: process.cwd(), source: null, tag: null, remote: undefined,
    stacks: [], rawHarnesses: [], harnesses: null, harnessesSpecified: false, name: null, lang: null, commitLang: null, board: null,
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
        if (val === undefined) {
          console.error(`\n  ✖  Missing value for ${arg}\n`);
          process.exit(2);
        }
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
      case '--commit-lang': {
        const val = (next() || '').toLowerCase();
        if (!VALID_COMMIT_LANGUAGES.includes(val)) {
          console.error(`Unknown commit language "${val}". Available: ${VALID_COMMIT_LANGUAGES.join(', ')}`);
          process.exit(2);
        }
        opts.commitLang = val;
        break;
      }
      case '--board': opts.board = true; break;
      case '--no-board': opts.board = false; break;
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
    try {
      opts.harnesses = parseHarnessSelection(opts.rawHarnesses);
    } catch (err) {
      console.error(`\n  ✖  ${err.message}\n`);
      process.exit(2);
    }
  }

  return opts;
}
if (isDirectEntrypoint(process.argv[1], __filename)) {
  runInit(process.argv.slice(2)).catch((err) => {
    console.error('Fatal:', err.message);
    process.exit(2);
  });
}
