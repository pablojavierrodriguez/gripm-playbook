#!/usr/bin/env node

/**
 * scripts/validate-repo.mjs
 *
 * Consistency guardian for the playbook repository itself.
 *
 * Checks:
 *   1. Every file listed in .playbook-manifest.json exists.
 *   2. Every UX rule id exists in the catalog AND is documented in the skill,
 *      with matching title and severity. (anti-divergence)
 *   3. The core layer contains no references to a specific product or stack.
 *   4. Every relative Markdown link resolves to an existing file.
 *   5. Every SKILL.md has valid frontmatter with a name and description.
 *   6. Status vocabulary is consistent across the canonical documents.
 *
 * Exit codes: 0 ok · 1 validation failed · 2 fatal
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { validateLocalCatalog, VALID_UX_PROFILES } from './lib/catalog-validator.mjs';
import {
  checkLlmsTxt,
  checkMarkdownLinks,
  checkReadmeHygiene,
  checkSkillFrontmatter,
  checkZeroInstallCliContract,
  validateStatusVocabulary,
} from './lib/doc-checks.mjs';
import { checkRootSkillsParity } from './lib/root-skills.mjs';
import { validateSlashCommandsAndPlugin } from './lib/commands-plugin.mjs';
import { validateAntigravityPlugin } from './lib/antigravity-plugin.mjs';
import { ERROR_CATALOG } from './lib/error-catalog.mjs';
import * as syncClassifier from './lib/sync-classifier.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const CANONICAL_STATUSES = ['ideas', 'draft', 'blocked', 'doing', 'review', 'ready', 'done', 'dismissed'];
const FORBIDDEN_IN_CORE = [
  'YourApp',
  'admin-portal',
  'formatAmount',
  'invariantValid',
  'credit_card_view_mode',
];

const errors = [];
const warnings = [];

const fail = (check, message) => errors.push(`[${check}] ${message}`);
const warn = (check, message) => warnings.push(`[${check}] ${message}`);

const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const exists = (rel) => fs.existsSync(path.join(ROOT, rel));

/** Maps the human labels used in the skill table to the ids used by the gate. */
const PYRAMID_ALIASES = {
  // English labels (current canonical wording of the QA skill).
  'strict typecheck': 'validate',
  typecheck: 'validate',
  'headless tests': 'test',
  'tests headless': 'test',
  'headless tests (unit & component integration)': 'test',
  'pure unit tests': 'test',
  'headless component & store integration': 'test',
  'spec - backlog consistency': 'spec',
  'file budget & modularity (< 1000 loc)': 'loc',
  'file budget & modularity': 'loc',
  'file budget': 'loc',
  'static ux audit': 'audit:ux',
  'production build': 'build',
  // Spanish labels (legacy wording, kept so older snapshots still validate).
  'typecheck estricto': 'validate',
  'tests unitarios y de integración': 'test',
  'consistencia spec ↔ backlog': 'spec',
  'presupuesto de archivo y modularidad': 'loc',
  'auditoría estática de ux': 'audit:ux',
  'build de producción': 'build',
};

function checkManifest() {
  if (!exists('.playbook-manifest.json')) {
    fail('manifest', '.playbook-manifest.json is missing');
    return null;
  }

  let manifest;
  try {
    manifest = JSON.parse(read('.playbook-manifest.json'));
  } catch (err) {
    fail('manifest', `.playbook-manifest.json is not valid JSON: ${err.message}`);
    return null;
  }

  const all = [...(manifest.core || [])];
  for (const [, pack] of Object.entries(manifest.stacks || {})) {
    for (const file of pack.files || []) all.push(file);
  }

  for (const file of all) {
    if (!exists(file)) fail('manifest', `listed in the manifest but missing on disk: ${file}`);
  }

  const coreSkills = (manifest.core || []).filter((f) => f.endsWith('SKILL.md'));
  if (coreSkills.length !== (manifest.coreSkills || []).length) {
    fail('manifest', `coreSkills lists ${(manifest.coreSkills || []).length} entries but core has ${coreSkills.length} SKILL.md files`);
  }

  checkVersionParity(ROOT, fail, manifest);
  checkDocsReferenceInstalledFiles(manifest);
  checkFallbackParity(manifest);
  checkPyramidParity();

  return manifest;
}

export function checkVersionParity(root = ROOT, report = fail, parsedManifest = null) {
  const versionErrors = [];
  const emit = (message) => {
    versionErrors.push(message);
    if (report) report('manifest', message);
  };

  const readJson = (rel) => {
    const abs = path.join(root, rel);
    if (!fs.existsSync(abs)) {
      emit(`${rel} is missing`);
      return null;
    }
    try {
      return JSON.parse(fs.readFileSync(abs, 'utf8'));
    } catch (err) {
      emit(`${rel} is not valid JSON: ${err.message}`);
      return null;
    }
  };

  const pkg = readJson('package.json');
  const manifest = parsedManifest ?? readJson('.playbook-manifest.json');
  const plugin = readJson('.claude-plugin/plugin.json');
  const marketplace = readJson('.claude-plugin/marketplace.json');
  const antigravityPlugin = readJson('plugin.json');

  const pkgVersion = typeof pkg?.version === 'string' ? pkg.version.trim() : '';
  if (pkg && !pkgVersion) emit('package.json is missing a valid "version"');

  if (manifest) {
    const manifestVersion = typeof manifest.version === 'string' ? manifest.version.trim() : '';
    if (!manifestVersion) {
      emit('.playbook-manifest.json is missing a valid "version"');
    } else if (pkgVersion && manifestVersion !== pkgVersion) {
      emit(`.playbook-manifest.json version (${manifestVersion}) does not match package.json version (${pkgVersion})`);
    }
  }

  if (plugin) {
    const pluginVersion = typeof plugin.version === 'string' ? plugin.version.trim() : '';
    if (!pluginVersion) {
      emit('.claude-plugin/plugin.json is missing a valid "version"');
    } else if (pkgVersion && pluginVersion !== pkgVersion) {
      emit(`.claude-plugin/plugin.json version (${pluginVersion}) does not match package.json version (${pkgVersion})`);
    }
  }

  if (marketplace && Array.isArray(marketplace.plugins)) {
    for (const [idx, entry] of marketplace.plugins.entries()) {
      const entryVersion = typeof entry?.version === 'string' ? entry.version.trim() : '';
      if (!entryVersion) {
        emit(`.claude-plugin/marketplace.json plugins[${idx}] is missing a valid "version"`);
      } else if (pkgVersion && entryVersion !== pkgVersion) {
        emit(`.claude-plugin/marketplace.json plugins[${idx}].version (${entryVersion}) does not match package.json version (${pkgVersion})`);
      }
    }
  }

  if (antigravityPlugin) {
    const agyVersion = typeof antigravityPlugin.version === 'string' ? antigravityPlugin.version.trim() : '';
    if (!agyVersion) {
      emit('plugin.json is missing a valid "version"');
    } else if (pkgVersion && agyVersion !== pkgVersion) {
      emit(`plugin.json version (${agyVersion}) does not match package.json version (${pkgVersion})`);
    }
  }

  return versionErrors;
}

function checkPyramidParity() {
  const skillPath = '.agents/skills/qa-auditor/SKILL.md';
  const gatePath = 'scripts/gate-qa.mjs';
  if (!exists(skillPath) || !exists(gatePath)) return;

  const gate = read(gatePath);
  const table = gate.match(/const PYRAMID_STEPS\s*=\s*\[([\s\S]*?)\n\];/);
  if (!table) {
    fail('pyramid', `${gatePath} no longer declares PYRAMID_STEPS`);
    return;
  }

  const gateSteps = [...table[1].matchAll(/id:\s*'([^']+)'/g)].map((m) => m[1]);
  const documented = [...read(skillPath).matchAll(/^\|\s*\d+\s*\|\s*([^|]+?)\s*\|[^|]*\|\s*(Sí|Yes)/gm)];

  if (!documented.length) {
    fail('pyramid', `${skillPath} no longer has a parseable pyramid table`);
    return;
  }

  for (const [, label, blocks] of documented) {
    if (blocks !== 'Sí' && blocks !== 'Yes') continue;
    const id = PYRAMID_ALIASES[label.trim().toLowerCase()] ?? label.trim().toLowerCase();
    if (!gateSteps.includes(id)) {
      fail(
        'pyramid',
        `${skillPath} declares "${label.trim()}" as blocking, but ${gatePath} does not execute it. A step that never runs cannot block a promotion, and the gap is invisible to anyone reading the docs.`,
      );
    }
  }
}

function checkDocsReferenceInstalledFiles(manifest) {
  const installed = new Set([
    ...(manifest.core || []),
    ...Object.values(manifest.stacks || {}).flatMap((pack) => pack.files || []),
  ]);

  const claim = /(?:node\s+)?(scripts\/[A-Za-z0-9._-]+\.(?:mjs|cjs))|(?:node\s+)((?:\.agents\/[A-Za-z0-9._\-/]+\.(?:mjs|cjs)))/g;

  const stackDocs = [];
  const stacksDir = path.join(ROOT, '.agents/stacks');
  if (fs.existsSync(stacksDir)) {
    const walk = (d) => {
      for (const entry of fs.readdirSync(d, { withFileTypes: true })) {
        const full = path.join(d, entry.name);
        if (entry.isDirectory()) walk(full);
        else if (entry.name.endsWith('.md')) stackDocs.push(path.relative(ROOT, full).replace(/\\/g, '/'));
      }
    };
    walk(stacksDir);
  }

  const docs = [
    '.agents/TEAM_PLAYBOOK.md',
    '.agents/STATE_MACHINE.md',
    '.agents/rules/git-workflow.md',
    ...fs.readdirSync(path.join(ROOT, '.agents/skills'), { withFileTypes: true })
      .filter((entry) => entry.isDirectory())
      .map((entry) => `.agents/skills/${entry.name}/SKILL.md`),
    ...stackDocs,
  ];

  const reported = new Set();
  for (const doc of docs) {
    if (!exists(doc)) continue;
    for (const match of read(doc).matchAll(claim)) {
      const target = match[1] || match[2];
      if (!target || installed.has(target)) continue;
      const key = `${doc}::${target}`;
      if (reported.has(key)) continue;
      reported.add(key);
      fail(
        'manifest',
        `${doc} tells the reader to run "${target}", but the manifest does not install it. A consumer would be instructed to run a command that does not exist in their repo.`,
      );
    }
  }
}

function checkFallbackParity(manifest) {
  const fallbackPath = 'scripts/sync-playbook.mjs';
  if (!exists(fallbackPath)) return;

  const source = read(fallbackPath);
  const block = source.match(/FALLBACK_CORE_FILES\s*=\s*\[([\s\S]*?)\]/);
  if (!block) {
    fail('manifest', `${fallbackPath} no longer declares FALLBACK_CORE_FILES`);
    return;
  }

  const fallback = [...block[1].matchAll(/'([^']+)'/g)].map((m) => m[1]);
  const core = manifest.core || [];

  for (const file of core) {
    if (!fallback.includes(file)) {
      fail('manifest', `${file} is in the manifest but missing from FALLBACK_CORE_FILES; offline syncs would install a smaller framework`);
    }
  }
  for (const file of fallback) {
    if (!core.includes(file)) {
      fail('manifest', `${file} is in FALLBACK_CORE_FILES but not in the manifest`);
    }
  }

  const fallbackStacks = syncClassifier.FALLBACK_STACKS;
  if (!fallbackStacks || typeof fallbackStacks !== 'object') {
    fail('manifest', 'scripts/lib/sync-classifier.mjs no longer exports FALLBACK_STACKS');
    return;
  }

  const manifestStacks = manifest.stacks || {};
  for (const [name, pack] of Object.entries(manifestStacks)) {
    const fbFiles = fallbackStacks[name];
    if (!Array.isArray(fbFiles)) {
      fail('manifest', `stack "${name}" is in the manifest but missing from FALLBACK_STACKS`);
      continue;
    }
    const mFiles = pack.files || [];
    for (const file of mFiles) {
      if (!fbFiles.includes(file)) {
        fail('manifest', `${file} (stack "${name}") is in the manifest but missing from FALLBACK_STACKS`);
      }
    }
    for (const file of fbFiles) {
      if (!mFiles.includes(file)) {
        fail('manifest', `${file} (stack "${name}") is in FALLBACK_STACKS but not in the manifest`);
      }
    }
  }
  for (const name of Object.keys(fallbackStacks)) {
    if (!Object.prototype.hasOwnProperty.call(manifestStacks, name)) {
      fail('manifest', `stack "${name}" is in FALLBACK_STACKS but not in the manifest`);
    }
  }
}

function checkRuleParity() {
  if (!exists('scripts/ux-rules.json')) {
    fail('rules', 'scripts/ux-rules.json is missing');
    return;
  }

  const catalog = JSON.parse(read('scripts/ux-rules.json'));
  const skillPath = '.agents/skills/code-level-ux-auditor/SKILL.md';
  if (!exists(skillPath)) {
    fail('rules', `${skillPath} is missing`);
    return;
  }
  const skill = read(skillPath);

  for (const rule of catalog.rules) {
    const heading = new RegExp(`###\\s*\\d+\\.\\s*\\[${rule.id}\\]\\s*·\\s*${rule.severity}\\s*·`);
    if (!heading.test(skill)) {
      fail('rules', `${rule.id} ("${rule.title}") is not documented in ${skillPath} with severity ${rule.severity}`);
      continue;
    }
    if (!skill.includes(rule.title)) {
      fail('rules', `${rule.id} title mismatch. Catalog: "${rule.title}". Check the documented heading text.`);
    }
    if (!rule.fix) fail('rules', `${rule.id} has no "fix" - the skill checklist depends on it`);
    if (!rule.signature) fail('rules', `${rule.id} has no "signature"`);
    if (!rule.impact) warn('rules', `${rule.id} has no "impact"`);
    if (!rule.profile || !VALID_UX_PROFILES.includes(rule.profile)) {
      fail('rules', `${rule.id} has missing or invalid "profile" ("${rule.profile}"). Allowed: ${VALID_UX_PROFILES.join(', ')}`);
    }
  }

  for (const match of skill.matchAll(/\[(UX-\d+)\]/g)) {
    if (!catalog.rules.some((rule) => rule.id === match[1])) {
      fail('rules', `${match[1]} is documented in the skill but does not exist in ux-rules.json`);
    }
  }

  if (/file !== 'ui'/.test(read('scripts/audit-ux-code.cjs'))) {
    fail('rules', "audit-ux-code.cjs still excludes the 'ui' directory, which hides findings in shadcn/Radix projects");
  }
}

function checkCorePurity() {
  const coreFiles = [
    '.agents/TEAM_PLAYBOOK.md',
    '.agents/STATE_MACHINE.md',
    '.agents/rules/git-workflow.md',
    ...fs.readdirSync(path.join(ROOT, '.agents/skills'), { withFileTypes: true })
      .filter((entry) => entry.isDirectory())
      .map((entry) => `.agents/skills/${entry.name}/SKILL.md`),
  ];

  for (const file of coreFiles) {
    if (!exists(file)) {
      warn('core', `missing: ${file}`);
      continue;
    }
    const content = read(file);
    for (const token of FORBIDDEN_IN_CORE) {
      if (content.includes(token)) {
        fail('core', `${file} references "${token}" - the core layer must stay stack and product agnostic. Move it to .agents/stacks/<tech>/ or genericise it.`);
      }
    }
  }

  for (const file of ['.agents/skills/pm-orchestrator/SKILL.md', '.agents/skills/principal-engineer/SKILL.md']) {
    if (exists(file) && /\bSupabase\b/.test(read(file))) {
      fail('core', `${file} prescribes Supabase. The core must describe the authorization layer generically and defer to the project's own rules.`);
    }
  }
}

export function checkStatusVocabulary(root = ROOT) {
  return validateStatusVocabulary(root, CANONICAL_STATUSES, root === ROOT ? fail : null);
}

export function checkLocalCatalog(root = ROOT) {
  return validateLocalCatalog(root, ROOT, fail);
}

export function checkErrorCatalogParity(root = ROOT, report = fail) {
  const seen = new Set();
  for (const entry of ERROR_CATALOG) {
    if (seen.has(entry.code)) {
      report('error-catalog', `duplicate canonical code in scripts/lib/error-catalog.mjs: ${entry.code}`);
    }
    seen.add(entry.code);
  }

  const qaSkillPath = path.join(root, '.agents', 'skills', 'qa-auditor', 'SKILL.md');
  if (!fs.existsSync(qaSkillPath)) return;
  const qaText = fs.readFileSync(qaSkillPath, 'utf8');

  for (const entry of ERROR_CATALOG) {
    if (!qaText.includes(`\`${entry.code}\``)) {
      report('error-catalog', `code "${entry.code}" exists in scripts/lib/error-catalog.mjs but is missing from .agents/skills/qa-auditor/SKILL.md`);
    }
  }

  const docCodes = new Set([...qaText.matchAll(/`((?:GATE|SLOP|DRIFT|HARNESS)-\d{3})`/g)].map((m) => m[1]));
  for (const code of docCodes) {
    if (!seen.has(code)) {
      report('error-catalog', `code "${code}" is documented in .agents/skills/qa-auditor/SKILL.md but missing from scripts/lib/error-catalog.mjs`);
    }
  }
}

export function checkSkillsMirror(root = ROOT) {
  return checkRootSkillsParity(root, root === ROOT ? fail : null);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const manifest = checkManifest();
  checkRuleParity();
  checkErrorCatalogParity();
  checkCorePurity();
  checkLlmsTxt(ROOT, fail);
  checkReadmeHygiene(ROOT, fail);
  checkMarkdownLinks(ROOT, fail);
  checkZeroInstallCliContract(ROOT, fail);
  checkSkillFrontmatter(ROOT, fail, warn);
  checkStatusVocabulary(ROOT);
  checkLocalCatalog(ROOT);
  checkRootSkillsParity(ROOT, fail);
  validateSlashCommandsAndPlugin(ROOT, fail);
  const pkgVersion = exists('package.json') ? JSON.parse(read('package.json')).version : null;
  validateAntigravityPlugin(ROOT, fail, { pkgVersion });

  console.log('');
  console.log('=====================================================');
  console.log('Playbook Repository Validator');
  console.log('=====================================================');

  if (warnings.length) {
    console.log('');
    for (const message of warnings) console.log(`⚠️  ${message}`);
  }

  if (errors.length) {
    console.log('');
    for (const message of errors) console.log(`❌ ${message}`);
    console.log('');
    console.log(`${errors.length} error(s), ${warnings.length} warning(s).`);
    console.log('=====================================================');
    console.log('');
    process.exit(1);
  }

  console.log('');
  console.log(`✅ Repository is consistent.${manifest ? ` Manifest v${manifest.version}.` : ''}`);
  console.log('=====================================================');
  console.log('');
}