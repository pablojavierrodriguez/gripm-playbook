/**
 * scripts/lib/selection.mjs
 *
 * Catalog, validation, and resolution for modular component selection
 * (agent skills, package.json scripts, documentation templates).
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { VALID_TIERS, VALID_COMMIT_LANGUAGES } from './tier-templates.mjs';

const __filename = fileURLToPath(import.meta.url);
const PACKAGE_ROOT = path.resolve(path.dirname(__filename), '..', '..');

export { VALID_TIERS, VALID_COMMIT_LANGUAGES };

export const DEFAULT_CORE_SKILLS = [
  'pm-orchestrator',
  'market-researcher',
  'product-designer',
  'principal-engineer',
  'qa-auditor',
  'code-level-ux-auditor',
  'release-management',
];

export const VALID_SCRIPTS = [
  'gate:qa',
  'gate:review',
  'audit:ux',
  'audit:ux:strict',
  'audit:repo',
  'audit:repo:strict',
  'check:loc',
  'validate:commit',
  'verify',
];

export const MINIMAL_SCRIPTS = ['verify', 'audit:ux', 'audit:repo', 'check:loc', 'validate:commit'];

export const SCRIPT_DEFINITIONS = {
  verify: 'playbook verify',
  'gate:qa': 'playbook gate',
  'gate:review': 'playbook review',
  'audit:ux': 'playbook audit',
  'audit:ux:strict': 'playbook audit --strict',
  'audit:repo': 'playbook audit-repo',
  'audit:repo:strict': 'playbook audit-repo --strict',
  'check:loc': 'playbook check-loc',
  'validate:commit': 'playbook validate-commit',
};

export const VALID_DOCS = [
  'domain',
  'sprint-spec',
];

export const DOC_FILE_MAP = {
  domain: 'docs/DOMAIN_TEMPLATE.md',
  'sprint-spec': 'docs/sprints/SPRINT_SPEC_TEMPLATE.md',
};

export const VALID_RULES = [
  'team-playbook',
  'state-machine',
  'git-workflow',
];

export const RULE_FILE_MAP = {
  'team-playbook': '.agents/TEAM_PLAYBOOK.md',
  'state-machine': '.agents/STATE_MACHINE.md',
  'git-workflow': '.agents/rules/git-workflow.md',
};

export const MODE_CHOICES = [
  { value: 'quick', label: 'Quick (Batteries Included) - all roles, rules, scripts and docs' },
  { value: 'custom', label: 'Custom (Component by Component) - granular selection' },
];

export const TIER_CHOICES = [
  { value: 'lite', label: 'Lite     - Skills + headless verification (audit-ux, check-loc, audit-repo, playbook verify), zero backlog paperwork' },
  { value: 'standard', label: 'Standard - Pragmatic backlog/tasks/ flow + gate-qa, configurable commit language' },
  { value: 'strict', label: 'Strict   - Enterprise governance (--strict gates, worktree lease, dev -> main release, English commits)' },
];

export const COMMIT_LANGUAGE_CHOICES = [
  { value: 'en', label: 'English (Conventional Commits in imperative English)' },
  { value: 'es', label: 'Spanish (Conventional Commits allowing Spanish or English)' },
  { value: 'bilingual', label: 'Bilingual / Any (Conventional Commits in English or Spanish)' },
];

export const PRESET_CHOICES = [
  { value: 'pragmatic', label: 'Pragmatic - Critical engineering & a11y checks (ignores cosmetic style warnings)' },
  { value: 'strict', label: 'Strict    - Full catalog enforcement (touch ergonomics, anti-slop, typography)' },
];

export const AUTOMATION_CHOICES = [
  { value: 'automated', label: 'Automated - Delivery state flow (draft -> doing -> review -> ready -> done) managed by sub-agents' },
  { value: 'manual', label: 'Manual    - Human-driven state transitions with agent assistance' },
];

export const HARNESS_CHOICES = [
  { value: 'antigravity', label: 'Antigravity     - AGENTS.md + .agents/agents/*.md + .agents/ skills' },
  { value: 'cursor', label: 'Cursor          - .cursor/rules/*.mdc' },
  { value: 'claude', label: 'Claude Code     - CLAUDE.md + .claude/agents/*.md + .claude/commands/*.md' },
  { value: 'copilot', label: 'VS Code Copilot - .github/copilot-instructions.md' },
  { value: 'windsurf', label: 'Windsurf        - .windsurf/rules/playbook.md' },
  { value: 'opencode', label: 'OpenCode        - opencode.json (AGENTS.md is already canonical)' },
];

export const VALID_HARNESSES = HARNESS_CHOICES.map((choice) => choice.value);

export const HARNESS_ALIASES = {
  'vscode-copilot': 'copilot',
  'claude-code': 'claude',
};

export function normalizeHarnessName(raw) {
  const token = String(raw || '').trim().toLowerCase();
  return HARNESS_ALIASES[token] || token;
}

/**
 * Parses CLI `--harness` / `--harnesses` input(s).
 * Returns `null` when omitted, `[]` when explicitly `none`, or deduplicated canonical harness names.
 * Rejects unknown harnesses and combining `none` with any other harness.
 */
export function parseHarnessSelection(inputs) {
  if (inputs === null || inputs === undefined) return null;
  const rawList = Array.isArray(inputs) ? inputs : [inputs];
  if (rawList.length === 0) return null;

  const selected = [];
  let sawNone = false;

  for (const entry of rawList) {
    const str = String(entry ?? '').trim();
    if (str === '') {
      const err = new Error(`Empty harness value. Available: ${VALID_HARNESSES.join(', ')}, none`);
      err.code = 'INVALID_SELECTION';
      throw err;
    }

    for (const part of str.split(',')) {
      const token = part.trim().toLowerCase();
      if (!token) continue;
      if (token === 'none') {
        sawNone = true;
        continue;
      }
      if (token === 'all') {
        for (const harness of VALID_HARNESSES) {
          if (!selected.includes(harness)) selected.push(harness);
        }
        continue;
      }
      const canonical = normalizeHarnessName(token);
      if (!VALID_HARNESSES.includes(canonical)) {
        const err = new Error(`Unknown harness "${token}". Available: ${VALID_HARNESSES.join(', ')}, none`);
        err.code = 'INVALID_SELECTION';
        throw err;
      }
      if (!selected.includes(canonical)) {
        selected.push(canonical);
      }
    }
  }

  if (sawNone && selected.length > 0) {
    const err = new Error(
      `Cannot combine "none" with other harnesses (${selected.join(', ')}). Pass "none" alone to install zero harness adapters.`,
    );
    err.code = 'INVALID_SELECTION';
    throw err;
  }

  return sawNone ? [] : selected;
}

/**
 * Resolves the default harness list when `--harness`/`--harnesses` is omitted:
 * preserves any saved array in the lockfile (including `[]` for explicit no-harness),
 * and falls back to `['antigravity']` only when no lockfile harness selection exists.
 */
export function resolveDefaultHarnesses(existingLock = null) {
  if (Array.isArray(existingLock?.harnesses)) {
    return [...existingLock.harnesses];
  }
  return ['antigravity'];
}

export const SKILL_LABELS = {
  'pm-orchestrator': 'pm-orchestrator      - Orchestration, Refinement Interview, Modes',
  'principal-engineer': 'principal-engineer   - Architecture, typed implementation, blast radius',
  'qa-auditor': 'qa-auditor           - Quality assurance, Verification Pyramid',
  'product-designer': 'product-designer     - UI/UX design, design system, tokens, touch',
  'market-researcher': 'market-researcher    - Market benchmarks, competitive analysis',
  'code-level-ux-auditor': 'code-level-ux-auditor- Static UX auditing, a11y, layout collision',
  'release-management': 'release-management   - 6-phase release protocol, SemVer, deploy, ready -> done',
};

export const SCRIPT_LABELS = {
  verify: 'verify            - playbook verify (headless diff & pyramid verification)',
  'gate:qa': 'gate:qa           - playbook gate (QA gatekeeper)',
  'gate:review': 'gate:review       - playbook review (review items check)',
  'audit:ux': 'audit:ux          - playbook audit (static UX auditor)',
  'audit:ux:strict': 'audit:ux:strict   - playbook audit --strict',
  'audit:repo': 'audit:repo        - playbook audit-repo (codebase health & anti-slop)',
  'audit:repo:strict': 'audit:repo:strict - playbook audit-repo --strict',
  'check:loc': 'check:loc         - playbook check-loc (file budget & modularity)',
  'validate:commit': 'validate:commit   - playbook validate-commit (Conventional Commits)',
};

export const DOC_LABELS = {
  domain: 'domain      - docs/DOMAIN_TEMPLATE.md (domain glossary template)',
  'sprint-spec': 'sprint-spec - docs/sprints/SPRINT_SPEC_TEMPLATE.md (sprint spec template)',
};

export const RULE_LABELS = {
  'team-playbook': 'team-playbook - .agents/TEAM_PLAYBOOK.md (roles and sub-agent contracts)',
  'state-machine': 'state-machine - .agents/STATE_MACHINE.md (delivery status lifecycle: draft -> done)',
  'git-workflow': 'git-workflow  - .agents/rules/git-workflow.md (Git discipline, worktrees, commits)',
};

/**
 * Loads the skills catalog from .playbook-manifest.json when available.
 */
export function loadCatalogFromManifest(manifestOrRoot = null) {
  let manifest = null;
  if (typeof manifestOrRoot === 'object' && manifestOrRoot !== null && !Array.isArray(manifestOrRoot)) {
    manifest = manifestOrRoot;
  } else {
    const root = typeof manifestOrRoot === 'string' ? manifestOrRoot : PACKAGE_ROOT;
    const manifestPath = path.join(root, '.playbook-manifest.json');
    if (fs.existsSync(manifestPath)) {
      try {
        manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
      } catch {}
    }
  }

  const skills = Array.isArray(manifest?.coreSkills) ? manifest.coreSkills : DEFAULT_CORE_SKILLS;
  return {
    skills,
    scripts: VALID_SCRIPTS,
    docs: VALID_DOCS,
    rules: VALID_RULES,
  };
}

/**
 * Parses a comma-separated list, 'all', 'none', or array into a validated array.
 * Throws an Error with descriptive message on unknown items.
 */
export function parseSelectionList(input, validItems, itemType = 'item') {
  if (input === null || input === undefined) return null;
  if (Array.isArray(input)) {
    const trimmed = input.map((s) => String(s).trim()).filter(Boolean);
    validateListItems(trimmed, validItems, itemType);
    return trimmed;
  }
  const str = String(input).trim();
  if (str === 'all') return [...validItems];
  if (str === 'none' || str === '') return [];

  const items = str.split(',').map((s) => s.trim()).filter(Boolean);
  validateListItems(items, validItems, itemType);
  return items;
}

function validateListItems(items, validItems, itemType) {
  for (const item of items) {
    if (!validItems.includes(item)) {
      const err = new Error(`Unknown ${itemType} "${item}". Available: ${validItems.join(', ')}`);
      err.code = 'INVALID_SELECTION';
      throw err;
    }
  }
}

export function getSkillChoices(availableSkills = DEFAULT_CORE_SKILLS) {
  return availableSkills.map((value) => ({
    value,
    label: SKILL_LABELS[value] || value,
  }));
}

export function getScriptChoices() {
  return VALID_SCRIPTS.map((value) => ({
    value,
    label: SCRIPT_LABELS[value] || value,
  }));
}

export function getDocChoices() {
  return VALID_DOCS.map((value) => ({
    value,
    label: DOC_LABELS[value] || value,
  }));
}

export function getRuleChoices() {
  return VALID_RULES.map((value) => ({
    value,
    label: RULE_LABELS[value] || value,
  }));
}

/**
 * Resolves final selection object from mode, explicit flags, and existing lockfile.
 */
export function resolveSelection({
  mode = 'quick',
  skills = null,
  scripts = null,
  docs = null,
  rules = null,
  existingSelection = null,
  availableSkills = DEFAULT_CORE_SKILLS,
} = {}) {
  const quickDefaults = {
    skills: [...availableSkills],
    scripts: [...VALID_SCRIPTS],
    docs: [...VALID_DOCS],
    rules: [...VALID_RULES],
  };

  if (mode === 'quick') {
    return {
      skills: skills !== null ? skills : quickDefaults.skills,
      scripts: scripts !== null ? scripts : quickDefaults.scripts,
      docs: docs !== null ? docs : quickDefaults.docs,
      rules: rules !== null ? rules : quickDefaults.rules,
    };
  }

  // Custom mode: explicit flags win, then existing selection, then quick defaults
  return {
    skills: skills !== null ? skills : (existingSelection?.skills ?? quickDefaults.skills),
    scripts: scripts !== null ? scripts : (existingSelection?.scripts ?? quickDefaults.scripts),
    docs: docs !== null ? docs : (existingSelection?.docs ?? quickDefaults.docs),
    rules: rules !== null ? rules : (existingSelection?.rules ?? quickDefaults.rules),
  };
}

export function resolveSyncSelection(optionsSelection, lockSelection, availableSkills) {
  if (optionsSelection) {
    return resolveSelection({
      mode: 'custom',
      skills: optionsSelection.skills ?? null,
      scripts: optionsSelection.scripts ?? null,
      docs: optionsSelection.docs ?? null,
      rules: optionsSelection.rules ?? null,
      existingSelection: lockSelection,
      availableSkills,
    });
  }
  if (lockSelection) {
    return resolveSelection({
      mode: 'custom',
      existingSelection: lockSelection,
      availableSkills,
    });
  }
  return resolveSelection({
    mode: 'quick',
    availableSkills,
  });
}

export function applySelectionFlag(arg, next, catalog, opts) {
  try {
    switch (arg) {
      case '--skills': opts.skills = parseSelectionList(next(), catalog.skills, 'skill'); break;
      case '--scripts': opts.scripts = parseSelectionList(next(), VALID_SCRIPTS, 'script'); break;
      case '--no-scripts': opts.noScripts = true; opts.scripts = []; break;
      case '--docs': opts.docs = parseSelectionList(next(), VALID_DOCS, 'doc'); break;
      case '--no-docs': opts.noDocs = true; opts.docs = []; break;
      case '--rules': opts.rules = parseSelectionList(next(), VALID_RULES, 'rule'); break;
      case '--no-rules': opts.noRules = true; opts.rules = []; break;
    }
  } catch (err) {
    console.error(`\n  ✖  ${err.message}\n`);
    process.exit(2);
  }
}

/**
 * Smart default governance tier:
 * - Preserves an explicit saved tier from lockfile or board config.
 * - Defaults to `standard` when `@gripm/board`, `backlog/tasks/`, or `.gripm/config.json` exists.
 * - Defaults to `lite` for standalone repositories.
 */
export function detectDefaultTier(repo, deps = {}, existingLock = null, existingConfig = null) {
  if (existingLock?.tier && VALID_TIERS.includes(existingLock.tier)) {
    return existingLock.tier;
  }
  if (existingConfig?.tier && VALID_TIERS.includes(existingConfig.tier)) {
    return existingConfig.tier;
  }
  const hasBoardDep = Boolean(deps && deps['@gripm/board']);
  const hasBacklogTasks = fs.existsSync(path.join(repo, 'backlog', 'tasks'));
  const hasBoardConfig = fs.existsSync(path.join(repo, '.gripm', 'config.json'));
  return (hasBoardDep || hasBacklogTasks || hasBoardConfig) ? 'standard' : 'lite';
}

/**
 * Resolves governance tier and audit rigor preset from CLI flags (`--tier` / `--preset`),
 * keeping backward compatibility with `--preset minimal|full|pragmatic|strict|lite|standard`.
 */
export function resolveTierAndPreset({ tier = null, preset = null, detectedTier = 'lite' } = {}) {
  let resolvedTier = tier || detectedTier;
  let resolvedPreset = null;

  if (preset === 'minimal' || preset === 'lite') {
    if (!tier) resolvedTier = 'lite';
    resolvedPreset = 'pragmatic';
  } else if (preset === 'standard') {
    if (!tier) resolvedTier = 'standard';
    resolvedPreset = 'pragmatic';
  } else if (preset === 'full' || preset === 'strict') {
    if (!tier) resolvedTier = 'strict';
    resolvedPreset = 'strict';
  } else if (preset === 'pragmatic') {
    resolvedPreset = 'pragmatic';
  }

  if (!resolvedPreset) {
    resolvedPreset = resolvedTier === 'strict' ? 'strict' : 'pragmatic';
  }

  return { tier: resolvedTier, preset: resolvedPreset };
}

export const BOARD_DEFAULTS = {
  theme: 'dark',
  density: 'comfortable',
  autoSave: true,
  mode: 'single',
  methodology: 'kanban',
  enabledTabs: { kanban: true, sprint: false, release: true },
  kanban: {
    showIdeasByDefault: false,
    showDoneHistoryByDefault: false,
    wipLimits: { 'col-doing': 0, 'col-review': 0, 'col-ready': 0 },
  },
  version: '1.0.0',
};

export function buildBoardConfig(answers) {
  const name = answers.projectName;
  return {
    projectName: name,
    projectId: name.toLowerCase().replace(/^@[^/]+\//, '').replace(/[^a-z0-9_-]/g, '-'),
    codePrefix: name.replace(/^@[^/]+\//, '').replace(/[^a-zA-Z0-9]/g, '').substring(0, 4).toUpperCase() || 'PROJ',
    language: answers.language,
    commitLanguage: answers.commitLanguage,
    tier: answers.tier,
    preset: answers.preset || 'pragmatic',
    automation: answers.automation || 'automated',
    ...BOARD_DEFAULTS,
    audit: { maxLines: 1000, warnLines: 500, strict: answers.tier === 'strict' && answers.preset === 'strict' },
  };
}

export function mergeBoardConfig(existing, answers, opts) {
  let changed = false;
  if (!existing.audit) {
    existing.audit = { maxLines: 1000, warnLines: 500, strict: false };
    changed = true;
  }
  if ((opts.tier || opts.presetImpliesTier || !existing.tier) && existing.tier !== answers.tier) {
    existing.tier = answers.tier;
    changed = true;
  }
  if ((opts.commitLang || opts.lang || opts.tier || !existing.commitLanguage) && existing.commitLanguage !== answers.commitLanguage) {
    existing.commitLanguage = answers.commitLanguage;
    changed = true;
  }
  if (opts.preset && existing.preset !== answers.preset) {
    existing.preset = answers.preset;
    changed = true;
  }
  if (opts.automation && existing.automation !== answers.automation) {
    existing.automation = answers.automation;
    changed = true;
  }
  return changed;
}
