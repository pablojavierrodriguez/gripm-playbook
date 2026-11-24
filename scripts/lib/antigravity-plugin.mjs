/**
 * scripts/lib/antigravity-plugin.mjs
 *
 * Native Antigravity plugin packaging, lean rule generation, agent parity,
 * and strict manifest validation for @gripm/playbook (.antigravity-plugin/).
 */

import fs from 'node:fs';
import path from 'node:path';
import { renderAntigravityAgents } from './antigravity-agents.mjs';

export const ANTIGRAVITY_PLUGIN_MANIFEST_PATH = '.antigravity-plugin/plugin.json';
export const ANTIGRAVITY_HOOKS_PATH = 'hooks.json';
export const ANTIGRAVITY_RULES_PATH = 'rules/AGENTS.md';
export const ANTIGRAVITY_AGENTS_DIR = 'agents';
export const ANTIGRAVITY_LOGO_PATH = 'assets/logo.svg';
export const ANTIGRAVITY_RULES_MAX_BYTES = 2048;
export const ANTIGRAVITY_MAX_SUGGESTED_PROMPTS = 3;

export const ANTIGRAVITY_PLUGIN_ALLOWED_FIELDS = new Set([
  'name',
  'displayName',
  'version',
  'description',
  'logo',
  'suggestedPrompts',
  'author',
  'homepage',
  'repository',
  'disabled',
]);

const ALLOWED_LOGO_EXT_RE = /\.(png|svg|jpe?g|webp)$/i;
const KEBAB_CASE_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const SEMVER_RE = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/;
const EM_OR_EN_DASH_RE = /[—–]/;

function walkStrings(value, visitor) {
  if (typeof value === 'string') {
    visitor(value);
    return;
  }
  if (Array.isArray(value)) {
    for (const item of value) walkStrings(item, visitor);
    return;
  }
  if (value && typeof value === 'object') {
    for (const item of Object.values(value)) walkStrings(item, visitor);
  }
}

/**
 * Generates the lean Antigravity plugin router rule (< 2 KB, plain Markdown
 * without YAML frontmatter). Defaults to Standalone `lite` mode so enabling
 * the plugin globally never imposes `backlog/tasks/` on unrelated repos.
 */
export function renderAntigravityPluginRules() {
  return [
    '# Gripm Playbook - Plugin Router',
    '',
    'Default to **Standalone (`lite`) Mode** with progressive disclosure:',
    '',
    '- **No forced scaffolding:** Do NOT create `backlog/tasks/`, `.playbook-lock.json`, or sprint files unless the repository already uses them or the user explicitly asks for Tracked Mode (`npx @gripm/playbook init`).',
    '- **Progressive disclosure:** Read a bundled `SKILL.md` only when its role or stack matches the active task.',
    '- **Adaptive operating modes:** Route trivial fixes to `principal-engineer` (Mode 1), UI changes to `product-designer` + `principal-engineer` (Mode 2), and multi-step features through `pm-orchestrator` (Mode 3).',
    '- **Isolated QA boundary:** Never self-certify code in the same thread; delegate verification to `qa-auditor` in a clean context.',
    '- **Zero-install verification:** Run `npx -y @gripm/playbook verify`, `audit`, `audit-repo`, or `check-loc` headlessly before handoff.',
    '- **Git and copy discipline:** Never commit or push without explicit user authorization. Never use Unicode em-dash or en-dash; use standard ` - ` hyphens.',
    '',
  ].join('\n');
}

/**
 * Derives the bundled `agents/*.md` payloads from canonical `.agents/` role
 * templates (`PLAY-095`), defaulting to `lite` tier for standalone plugin use.
 */
export function getAntigravityPluginAgents() {
  return renderAntigravityAgents({ tier: 'lite', commitLanguage: 'en' }).map((agent) => {
    const fileName = path.posix.basename(agent.relativePath);
    return {
      fileName,
      relativePath: `${ANTIGRAVITY_AGENTS_DIR}/${fileName}`,
      content: agent.content,
    };
  });
}

function syncFile(absPath, content, dryRun, stats) {
  if (!fs.existsSync(absPath)) {
    if (!dryRun) {
      fs.mkdirSync(path.dirname(absPath), { recursive: true });
      fs.writeFileSync(absPath, content, 'utf8');
    }
    stats.created += 1;
    return;
  }

  const existing = fs.readFileSync(absPath, 'utf8');
  if (existing === content) {
    stats.unchanged += 1;
    return;
  }

  if (!dryRun) {
    fs.mkdirSync(path.dirname(absPath), { recursive: true });
    fs.writeFileSync(absPath, content, 'utf8');
  }
  stats.updated += 1;
}

/**
 * Synchronizes bundled `agents/*.md` and `rules/AGENTS.md` from canonical
 * playbook sources without manual forks.
 */
export function syncAntigravityPlugin(root, { dryRun = false } = {}) {
  const agents = getAntigravityPluginAgents();
  const stats = {
    agents: agents.map((a) => a.fileName),
    rulesPath: ANTIGRAVITY_RULES_PATH,
    created: 0,
    updated: 0,
    unchanged: 0,
    removed: 0,
  };

  const agentsDir = path.join(root, ANTIGRAVITY_AGENTS_DIR);
  const expectedFiles = new Set(agents.map((a) => a.fileName));

  if (fs.existsSync(agentsDir)) {
    for (const entry of fs.readdirSync(agentsDir, { withFileTypes: true })) {
      if (!entry.isFile() || !expectedFiles.has(entry.name)) {
        if (!dryRun) {
          fs.rmSync(path.join(agentsDir, entry.name), { recursive: true, force: true });
        }
        stats.removed += 1;
      }
    }
  }

  for (const agent of agents) {
    syncFile(path.join(root, agent.relativePath), agent.content, dryRun, stats);
  }

  syncFile(path.join(root, ANTIGRAVITY_RULES_PATH), renderAntigravityPluginRules(), dryRun, stats);
  return stats;
}

/**
 * Checks parity and constraints for `rules/AGENTS.md` and `agents/*.md`.
 */
export function checkAntigravityPluginParity(root, onFail) {
  const errors = [];
  const report = (msg) => {
    errors.push(msg);
    if (onFail) onFail('antigravity-plugin', msg);
  };

  const rulesAbs = path.join(root, ANTIGRAVITY_RULES_PATH);
  if (!fs.existsSync(rulesAbs)) {
    report(`${ANTIGRAVITY_RULES_PATH} is missing. Run "npm run plugin:sync".`);
  } else {
    const rulesContent = fs.readFileSync(rulesAbs, 'utf8');
    const normalized = rulesContent.replace(/\r\n/g, '\n');
    if (normalized.startsWith('---\n') || normalized === '---') {
      report(`${ANTIGRAVITY_RULES_PATH} must be plain Markdown without YAML frontmatter`);
    }
    const byteSize = Buffer.byteLength(rulesContent, 'utf8');
    if (byteSize > ANTIGRAVITY_RULES_MAX_BYTES) {
      report(`${ANTIGRAVITY_RULES_PATH} exceeds ${ANTIGRAVITY_RULES_MAX_BYTES} bytes (${byteSize} bytes)`);
    }
    if (EM_OR_EN_DASH_RE.test(rulesContent)) {
      report(`${ANTIGRAVITY_RULES_PATH} contains unicode em-dash or en-dash; use standard " - "`);
    }
    if (!/Standalone/i.test(rulesContent) || !/lite/i.test(rulesContent)) {
      report(`${ANTIGRAVITY_RULES_PATH} must default to Standalone lite mode`);
    }
    if (rulesContent !== renderAntigravityPluginRules()) {
      report(`${ANTIGRAVITY_RULES_PATH} drifted from renderAntigravityPluginRules(). Run "npm run plugin:sync".`);
    }
  }

  const agentsDir = path.join(root, ANTIGRAVITY_AGENTS_DIR);
  const expectedAgents = getAntigravityPluginAgents();
  if (!fs.existsSync(agentsDir) || !fs.statSync(agentsDir).isDirectory()) {
    report(`${ANTIGRAVITY_AGENTS_DIR}/ directory is missing. Run "npm run plugin:sync".`);
    return errors;
  }

  const expectedNames = new Set(expectedAgents.map((a) => a.fileName));
  for (const entry of fs.readdirSync(agentsDir, { withFileTypes: true })) {
    if (!entry.isFile() || !expectedNames.has(entry.name)) {
      report(`Unexpected entry in ${ANTIGRAVITY_AGENTS_DIR}/: ${entry.name}. Run "npm run plugin:sync".`);
    }
  }

  for (const agent of expectedAgents) {
    const abs = path.join(root, agent.relativePath);
    if (!fs.existsSync(abs)) {
      report(`Missing bundled agent ${agent.relativePath}. Run "npm run plugin:sync".`);
      continue;
    }
    const actual = fs.readFileSync(abs, 'utf8');
    if (actual !== agent.content) {
      report(`Drift detected in ${agent.relativePath}. Run "npm run plugin:sync".`);
    }
    if (EM_OR_EN_DASH_RE.test(actual)) {
      report(`${agent.relativePath} contains unicode em-dash or en-dash; use standard " - "`);
    }
  }

  return errors;
}

/**
 * Validates `.antigravity-plugin/plugin.json`, `logo` asset, `rules/AGENTS.md`,
 * and bundled `agents/*.md` parity.
 */
export function validateAntigravityPlugin(root, onFail, { pkgVersion = null } = {}) {
  const errors = [];
  const report = (msg) => {
    errors.push(msg);
    if (onFail) onFail('antigravity-plugin', msg);
  };

  const manifestAbs = path.join(root, ANTIGRAVITY_PLUGIN_MANIFEST_PATH);
  if (!fs.existsSync(manifestAbs)) {
    report(`${ANTIGRAVITY_PLUGIN_MANIFEST_PATH} is missing`);
    return errors;
  }

  let manifest;
  try {
    manifest = JSON.parse(fs.readFileSync(manifestAbs, 'utf8'));
  } catch (err) {
    report(`${ANTIGRAVITY_PLUGIN_MANIFEST_PATH} is not valid JSON: ${err.message}`);
    return errors;
  }

  if (!manifest || typeof manifest !== 'object' || Array.isArray(manifest)) {
    report(`${ANTIGRAVITY_PLUGIN_MANIFEST_PATH} root must be a JSON object`);
    return errors;
  }

  for (const key of Object.keys(manifest)) {
    if (!ANTIGRAVITY_PLUGIN_ALLOWED_FIELDS.has(key)) {
      report(`${ANTIGRAVITY_PLUGIN_MANIFEST_PATH} contains unsupported top-level field "${key}"`);
    }
  }

  if (typeof manifest.name !== 'string' || !KEBAB_CASE_RE.test(manifest.name)) {
    report(`${ANTIGRAVITY_PLUGIN_MANIFEST_PATH} "name" must be lowercase kebab-case`);
  }
  if (typeof manifest.description !== 'string' || !manifest.description.trim()) {
    report(`${ANTIGRAVITY_PLUGIN_MANIFEST_PATH} missing required non-empty "description"`);
  }
  if (typeof manifest.version !== 'string' || !SEMVER_RE.test(manifest.version)) {
    report(`${ANTIGRAVITY_PLUGIN_MANIFEST_PATH} "version" must be valid SemVer`);
  } else if (pkgVersion && manifest.version !== pkgVersion) {
    report(`${ANTIGRAVITY_PLUGIN_MANIFEST_PATH} version (${manifest.version}) does not match package.json version (${pkgVersion})`);
  }

  if (manifest.displayName !== undefined && (typeof manifest.displayName !== 'string' || !manifest.displayName.trim())) {
    report(`${ANTIGRAVITY_PLUGIN_MANIFEST_PATH} "displayName" must be a non-empty string`);
  }

  if (manifest.logo !== undefined) {
    if (typeof manifest.logo !== 'string' || !manifest.logo.trim()) {
      report(`${ANTIGRAVITY_PLUGIN_MANIFEST_PATH} "logo" must be a non-empty relative path`);
    } else if (/^https?:\/\//i.test(manifest.logo) || path.isAbsolute(manifest.logo)) {
      report(`${ANTIGRAVITY_PLUGIN_MANIFEST_PATH} "logo" must be a relative path, not a URL or absolute path: ${manifest.logo}`);
    } else if (!ALLOWED_LOGO_EXT_RE.test(manifest.logo)) {
      report(`${ANTIGRAVITY_PLUGIN_MANIFEST_PATH} "logo" must end with .png, .svg, .jpg, .jpeg, or .webp`);
    } else {
      const logoAbs = path.resolve(root, manifest.logo);
      const rel = path.relative(root, logoAbs);
      if (rel.startsWith('..') || path.isAbsolute(rel)) {
        report(`${ANTIGRAVITY_PLUGIN_MANIFEST_PATH} "logo" escapes repository root: ${manifest.logo}`);
      } else if (!fs.existsSync(logoAbs)) {
        report(`${ANTIGRAVITY_PLUGIN_MANIFEST_PATH} "logo" points to missing file: ${manifest.logo}`);
      }
    }
  }

  if (manifest.suggestedPrompts !== undefined) {
    if (!Array.isArray(manifest.suggestedPrompts)) {
      report(`${ANTIGRAVITY_PLUGIN_MANIFEST_PATH} "suggestedPrompts" must be an array`);
    } else {
      if (manifest.suggestedPrompts.length > ANTIGRAVITY_MAX_SUGGESTED_PROMPTS) {
        report(`${ANTIGRAVITY_PLUGIN_MANIFEST_PATH} "suggestedPrompts" exceeds max ${ANTIGRAVITY_MAX_SUGGESTED_PROMPTS} entries (${manifest.suggestedPrompts.length})`);
      }
      for (const [idx, prompt] of manifest.suggestedPrompts.entries()) {
        if (typeof prompt !== 'string' || !prompt.trim()) {
          report(`${ANTIGRAVITY_PLUGIN_MANIFEST_PATH} suggestedPrompts[${idx}] must be a non-empty string`);
        }
      }
    }
  }

  walkStrings(manifest, (str) => {
    if (EM_OR_EN_DASH_RE.test(str)) {
      report(`${ANTIGRAVITY_PLUGIN_MANIFEST_PATH} contains unicode em-dash or en-dash in "${str}"`);
    }
  });

  const parityErrors = checkAntigravityPluginParity(root, onFail);
  const hooksErrors = validateAntigravityHooks(root, onFail);
  return [...errors, ...parityErrors, ...hooksErrors];
}

const HOOK_SCRIPT_MAX_LOC = 100;
const HOOK_HANDLER_CMD_RE = /^node\s+\.\/(hooks\/[A-Za-z0-9._-]+\.mjs)\b/;

function validateHookHandler(root, groupName, eventName, handler, report) {
  if (!handler || typeof handler !== 'object' || Array.isArray(handler)) {
    report(`${ANTIGRAVITY_HOOKS_PATH} ${groupName}.${eventName} handler must be an object`);
    return;
  }
  if (handler.type !== undefined && handler.type !== 'command') {
    report(`${ANTIGRAVITY_HOOKS_PATH} ${groupName}.${eventName} handler "type" must be "command"`);
  }
  if (typeof handler.command !== 'string' || !handler.command.trim()) {
    report(`${ANTIGRAVITY_HOOKS_PATH} ${groupName}.${eventName} handler missing non-empty "command"`);
    return;
  }
  const match = handler.command.trim().match(HOOK_HANDLER_CMD_RE);
  if (!match) {
    report(`${ANTIGRAVITY_HOOKS_PATH} ${groupName}.${eventName} handler must invoke a portable "node ./hooks/<script>.mjs" command`);
    return;
  }
  const scriptRel = match[1];
  const scriptAbs = path.join(root, scriptRel);
  if (!fs.existsSync(scriptAbs)) {
    report(`${ANTIGRAVITY_HOOKS_PATH} ${groupName}.${eventName} references missing script: ${scriptRel}`);
    return;
  }
  const source = fs.readFileSync(scriptAbs, 'utf8');
  const loc = source.split(/\r?\n/).length;
  if (loc >= HOOK_SCRIPT_MAX_LOC) {
    report(`${scriptRel} exceeds ${HOOK_SCRIPT_MAX_LOC} LOC (${loc})`);
  }
  if (EM_OR_EN_DASH_RE.test(source)) {
    report(`${scriptRel} contains unicode em-dash or en-dash; use standard " - "`);
  }
}

/**
 * Validates root `hooks.json` schema, `enabled: false` opt-in default,
 * handler script existence (< 100 LOC), and absence of `PostToolUse`/`Stop`.
 */
export function validateAntigravityHooks(root, onFail) {
  const errors = [];
  const report = (msg) => {
    errors.push(msg);
    if (onFail) onFail('antigravity-hooks', msg);
  };

  if (fs.existsSync(path.join(root, 'hooks', 'hooks.json'))) {
    report('hooks/hooks.json must not exist; hooks.json must sit at the repository/plugin root');
  }

  const hooksAbs = path.join(root, ANTIGRAVITY_HOOKS_PATH);
  if (!fs.existsSync(hooksAbs)) {
    report(`${ANTIGRAVITY_HOOKS_PATH} is missing`);
    return errors;
  }

  let hooksConfig;
  try {
    hooksConfig = JSON.parse(fs.readFileSync(hooksAbs, 'utf8'));
  } catch (err) {
    report(`${ANTIGRAVITY_HOOKS_PATH} is not valid JSON: ${err.message}`);
    return errors;
  }

  if (!hooksConfig || typeof hooksConfig !== 'object' || Array.isArray(hooksConfig)) {
    report(`${ANTIGRAVITY_HOOKS_PATH} root must be a JSON object`);
    return errors;
  }

  walkStrings(hooksConfig, (str) => {
    if (EM_OR_EN_DASH_RE.test(str)) {
      report(`${ANTIGRAVITY_HOOKS_PATH} contains unicode em-dash or en-dash in "${str}"`);
    }
  });

  const groupNames = Object.keys(hooksConfig);
  if (groupNames.length === 0) {
    report(`${ANTIGRAVITY_HOOKS_PATH} must define at least one named hook group`);
    return errors;
  }

  for (const [groupName, group] of Object.entries(hooksConfig)) {
    if (!group || typeof group !== 'object' || Array.isArray(group)) {
      report(`${ANTIGRAVITY_HOOKS_PATH} group "${groupName}" must be an object`);
      continue;
    }
    if (group.enabled !== false) {
      report(`${ANTIGRAVITY_HOOKS_PATH} group "${groupName}" must set "enabled": false by default`);
    }
    if (group.PostToolUse !== undefined) {
      report(`${ANTIGRAVITY_HOOKS_PATH} group "${groupName}" must not ship PostToolUse hooks`);
    }
    if (group.Stop !== undefined) {
      report(`${ANTIGRAVITY_HOOKS_PATH} group "${groupName}" must not ship Stop hooks`);
    }
    if (group.SessionStart !== undefined) {
      if (!Array.isArray(group.SessionStart)) {
        report(`${ANTIGRAVITY_HOOKS_PATH} ${groupName}.SessionStart must be a flat array`);
      } else {
        for (const handler of group.SessionStart) {
          validateHookHandler(root, groupName, 'SessionStart', handler, report);
        }
      }
    }
    if (group.PreToolUse !== undefined) {
      if (!Array.isArray(group.PreToolUse)) {
        report(`${ANTIGRAVITY_HOOKS_PATH} ${groupName}.PreToolUse must be an array`);
      } else {
        for (const entry of group.PreToolUse) {
          if (!entry || typeof entry !== 'object' || typeof entry.matcher !== 'string' || !Array.isArray(entry.hooks)) {
            report(`${ANTIGRAVITY_HOOKS_PATH} ${groupName}.PreToolUse entries must have string "matcher" and array "hooks"`);
            continue;
          }
          for (const handler of entry.hooks) {
            validateHookHandler(root, groupName, 'PreToolUse', handler, report);
          }
        }
      }
    }
  }

  return errors;
}
