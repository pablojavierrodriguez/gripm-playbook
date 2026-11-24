/**
 * scripts/lib/commands-plugin.mjs
 *
 * Canonical slash command definitions, harness command mirroring (.claude/commands/,
 * .windsurf/workflows/), and repository validation for workflows + .claude-plugin/.
 */

import fs from 'node:fs';
import path from 'node:path';
import { sha256, classifyLocalFile } from './sync-classifier.mjs';
import { normalizeHarnessName } from './selection.mjs';
import { renderAntigravityAgents } from './harness-templates.mjs';

export const SLASH_COMMAND_NAMES = [
  'discover',
  'refine',
  'audit-ux',
  'audit-health',
  'qa-blind',
  'ship',
];

export const WORKFLOW_FILES = SLASH_COMMAND_NAMES.map((name) => `.agents/workflows/${name}.md`);
export const CLAUDE_COMMAND_FILES = SLASH_COMMAND_NAMES.map((name) => `.claude/commands/${name}.md`);

export const HARNESS_COMMAND_DIRS = {
  claude: '.claude/commands',
  windsurf: '.windsurf/workflows',
};

const EM_OR_EN_DASH_RE = /[—–]/;
const SEMVER_RE = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/;

function stripInlineCode(text) {
  return String(text || '').replace(/`[^`]*`/g, '');
}

function readWorkflowContent(targetRepo, name, workflowContents, sourceDir) {
  const canonicalRel = `.agents/workflows/${name}.md`;
  if (workflowContents instanceof Map && workflowContents.has(canonicalRel)) {
    return workflowContents.get(canonicalRel);
  }
  const targetFile = path.join(targetRepo, canonicalRel);
  if (fs.existsSync(targetFile)) {
    return fs.readFileSync(targetFile, 'utf8');
  }
  if (sourceDir) {
    const srcFile = path.join(sourceDir, canonicalRel);
    if (fs.existsSync(srcFile)) {
      return fs.readFileSync(srcFile, 'utf8');
    }
  }
  return null;
}

function syncManagedAdapterFile({
  targetRepo,
  relPath,
  content,
  lockFiles = {},
  nextLockFiles = {},
  nextCustomizations = new Set(),
  protectedFiles = [],
  stats = null,
  dryRun = false,
  force = false,
  c = null,
}) {
  const absPath = path.join(targetRepo, relPath);
  const remoteHash = sha256(content);

  if (!fs.existsSync(absPath)) {
    if (!dryRun) {
      fs.mkdirSync(path.dirname(absPath), { recursive: true });
      fs.writeFileSync(absPath, content, 'utf8');
    }
    if (c) console.log(`  ${c.green('✔')} ${c.green('created'.padEnd(10))} ${relPath}`);
    if (stats) stats.created += 1;
    nextLockFiles[relPath] = remoteHash;
    return;
  }

  const localContent = fs.readFileSync(absPath, 'utf8');
  const localHash = sha256(localContent);

  if (localHash === remoteHash) {
    if (c) console.log(`  ${c.dim('•')} ${c.dim('unchanged'.padEnd(10))} ${relPath}`);
    if (stats) stats.unchanged += 1;
    nextLockFiles[relPath] = localHash;
    return;
  }

  const classification = classifyLocalFile({
    localHash,
    knownHash: lockFiles[relPath],
    wasCustomization: nextCustomizations.has(relPath),
  });

  if (classification !== 'managed' && !force) {
    protectedFiles.push(relPath);
    nextCustomizations.add(relPath);
    nextLockFiles[relPath] = localHash;
    if (c) console.log(`  ${c.yellow('▲')} ${c.yellow('protected'.padEnd(10))} ${relPath} ${c.dim('(local edits - tracked as a customization)')}`);
    if (stats) stats.protected += 1;
    return;
  }

  if (!dryRun) {
    fs.mkdirSync(path.dirname(absPath), { recursive: true });
    fs.writeFileSync(absPath, content, 'utf8');
  }
  nextCustomizations.delete(relPath);
  nextLockFiles[relPath] = remoteHash;
  if (c) console.log(`  ${c.cyan('✔')} ${c.cyan('updated'.padEnd(10))} ${relPath}`);
  if (stats) stats.updated += 1;
}

/**
 * Installs/updates harness-specific command directories (.claude/commands/, .windsurf/workflows/)
 * from canonical .agents/workflows/*.md files when those harnesses are active.
 * Writes nothing when harnesses is null, empty (none), or excludes those harnesses.
 */
export function syncHarnessCommands({
  targetRepo,
  harnesses,
  workflowContents = null,
  sourceDir = null,
  lockFiles = {},
  nextLockFiles = {},
  nextCustomizations = new Set(),
  protectedFiles = [],
  stats = null,
  dryRun = false,
  force = false,
  c = null,
}) {
  if (!Array.isArray(harnesses) || harnesses.length === 0) return;
  const active = new Set(harnesses.map(normalizeHarnessName));

  for (const [harness, targetDir] of Object.entries(HARNESS_COMMAND_DIRS)) {
    if (!active.has(harness)) continue;

    for (const name of SLASH_COMMAND_NAMES) {
      const content = readWorkflowContent(targetRepo, name, workflowContents, sourceDir);
      if (content === null) continue;

      syncManagedAdapterFile({
        targetRepo,
        relPath: `${targetDir}/${name}.md`,
        content,
        lockFiles,
        nextLockFiles,
        nextCustomizations,
        protectedFiles,
        stats,
        dryRun,
        force,
        c,
      });
    }
  }
}

/**
 * Installs/updates native Antigravity agent definitions (.agents/agents/*.md)
 * when the `antigravity` harness is active, preserving local customizations via lockfile provenance.
 * Returns the list of managed agent relative paths (empty when antigravity is inactive).
 */
export function syncAntigravityAgents({
  targetRepo,
  harnesses,
  tier = 'standard',
  commitLanguage = 'en',
  lockFiles = {},
  nextLockFiles = {},
  nextCustomizations = new Set(),
  protectedFiles = [],
  stats = null,
  dryRun = false,
  force = false,
  c = null,
}) {
  if (!Array.isArray(harnesses) || harnesses.length === 0) return [];
  const active = new Set(harnesses.map(normalizeHarnessName));
  if (!active.has('antigravity')) return [];

  const agents = renderAntigravityAgents({ tier, commitLanguage });
  const paths = [];
  for (const agent of agents) {
    paths.push(agent.relativePath);
    syncManagedAdapterFile({
      targetRepo,
      relPath: agent.relativePath,
      content: agent.content,
      lockFiles,
      nextLockFiles,
      nextCustomizations,
      protectedFiles,
      stats,
      dryRun,
      force,
      c,
    });
  }
  return paths;
}

function validateWorkflowFile(root, relPath, onFail) {
  const full = path.join(root, relPath);
  if (!fs.existsSync(full)) {
    onFail('commands', `missing canonical workflow file: ${relPath}`);
    return null;
  }

  const raw = fs.readFileSync(full, 'utf8');
  const normalized = raw.replace(/\r\n/g, '\n');
  if (!normalized.startsWith('---\n')) {
    onFail('commands', `${relPath} must start with YAML frontmatter`);
  } else {
    const end = normalized.indexOf('\n---', 4);
    if (end === -1) {
      onFail('commands', `${relPath} YAML frontmatter is not closed`);
    } else {
      const fm = normalized.slice(4, end);
      const desc = fm.match(/^description:\s*(.+)$/m);
      if (!desc || !desc[1].trim()) {
        onFail('commands', `${relPath} frontmatter must declare a non-empty description`);
      }
    }
  }

  if (!/Standalone Mode/i.test(raw) || !/Tracked Mode/i.test(raw)) {
    onFail('commands', `${relPath} must document both Standalone Mode and Tracked Mode`);
  }
  if (EM_OR_EN_DASH_RE.test(stripInlineCode(raw))) {
    onFail('commands', `${relPath} contains unicode em-dash or en-dash; use standard " - "`);
  }
  return raw;
}

function resolvePluginPath(root, relPath, field, onFail) {
  if (typeof relPath !== 'string' || !relPath.trim()) {
    onFail('plugin', `.claude-plugin/plugin.json "${field}" contains an empty path`);
    return null;
  }
  const abs = path.resolve(root, relPath);
  const rel = path.relative(root, abs);
  if (rel.startsWith('..') || path.isAbsolute(rel)) {
    onFail('plugin', `.claude-plugin/plugin.json "${field}" escapes repository root: ${relPath}`);
    return null;
  }
  if (!fs.existsSync(abs)) {
    onFail('plugin', `.claude-plugin/plugin.json "${field}" points to missing path: ${relPath}`);
    return null;
  }
  return abs;
}

function checkNoDashesInObject(obj, label, onFail) {
  const walk = (val) => {
    if (typeof val === 'string') {
      if (EM_OR_EN_DASH_RE.test(val)) {
        onFail('plugin', `${label} contains unicode em-dash or en-dash in "${val}"`);
      }
      return;
    }
    if (Array.isArray(val)) {
      val.forEach(walk);
    } else if (val && typeof val === 'object') {
      Object.values(val).forEach(walk);
    }
  };
  walk(obj);
}

function validatePluginJson(root, onFail) {
  const rel = '.claude-plugin/plugin.json';
  const full = path.join(root, rel);
  if (!fs.existsSync(full)) {
    onFail('plugin', `${rel} is missing`);
    return null;
  }

  let plugin;
  try {
    plugin = JSON.parse(fs.readFileSync(full, 'utf8'));
  } catch (err) {
    onFail('plugin', `${rel} is not valid JSON: ${err.message}`);
    return null;
  }

  if (!plugin || typeof plugin !== 'object' || Array.isArray(plugin)) {
    onFail('plugin', `${rel} root must be a JSON object`);
    return null;
  }

  for (const field of ['name', 'version', 'description']) {
    if (typeof plugin[field] !== 'string' || !plugin[field].trim()) {
      onFail('plugin', `${rel} missing required non-empty "${field}"`);
    }
  }
  if (plugin.version && !SEMVER_RE.test(plugin.version)) {
    onFail('plugin', `${rel} "version" must be valid SemVer (${plugin.version})`);
  }
  if (!plugin.author || typeof plugin.author.name !== 'string' || !plugin.author.name.trim()) {
    onFail('plugin', `${rel} missing "author.name"`);
  }

  checkNoDashesInObject(plugin, rel, onFail);

  for (const field of ['skills', 'commands', 'agents', 'hooks']) {
    if (plugin[field] === undefined) continue;
    const entries = Array.isArray(plugin[field]) ? plugin[field] : [plugin[field]];
    for (const item of entries) {
      resolvePluginPath(root, item, field, onFail);
    }
  }

  const cmdEntries = Array.isArray(plugin.commands)
    ? plugin.commands
    : typeof plugin.commands === 'string'
      ? [plugin.commands]
      : [];
  const resolvedCmds = new Set(
    cmdEntries.map((entry) => path.resolve(root, entry)),
  );
  for (const name of SLASH_COMMAND_NAMES) {
    const cmdAbs = path.join(root, '.claude', 'commands', `${name}.md`);
    const dirAbs = path.join(root, '.claude', 'commands');
    if (!resolvedCmds.has(cmdAbs) && !resolvedCmds.has(dirAbs)) {
      onFail('plugin', `${rel} "commands" does not reference .claude/commands/${name}.md`);
    }
  }

  return plugin;
}

function validateMarketplaceJson(root, plugin, onFail) {
  const rel = '.claude-plugin/marketplace.json';
  const full = path.join(root, rel);
  if (!fs.existsSync(full)) {
    onFail('plugin', `${rel} is missing`);
    return;
  }

  let marketplace;
  try {
    marketplace = JSON.parse(fs.readFileSync(full, 'utf8'));
  } catch (err) {
    onFail('plugin', `${rel} is not valid JSON: ${err.message}`);
    return;
  }

  if (!marketplace || typeof marketplace !== 'object' || Array.isArray(marketplace)) {
    onFail('plugin', `${rel} root must be a JSON object`);
    return;
  }

  if (typeof marketplace.name !== 'string' || !marketplace.name.trim()) {
    onFail('plugin', `${rel} missing required non-empty "name"`);
  }
  if (!marketplace.owner || typeof marketplace.owner.name !== 'string' || !marketplace.owner.name.trim()) {
    onFail('plugin', `${rel} missing required "owner.name"`);
  }
  if (!Array.isArray(marketplace.plugins) || marketplace.plugins.length === 0) {
    onFail('plugin', `${rel} must define a non-empty "plugins" array`);
    return;
  }

  checkNoDashesInObject(marketplace, rel, onFail);

  for (const [idx, entry] of marketplace.plugins.entries()) {
    if (!entry || typeof entry !== 'object') {
      onFail('plugin', `${rel} plugins[${idx}] must be an object`);
      continue;
    }
    for (const field of ['name', 'source', 'description', 'version']) {
      if (typeof entry[field] !== 'string' || !entry[field].trim()) {
        onFail('plugin', `${rel} plugins[${idx}] missing required "${field}"`);
      }
    }
    if (typeof entry.source === 'string' && (entry.source.startsWith('./') || entry.source.startsWith('../'))) {
      resolvePluginPath(root, entry.source, `plugins[${idx}].source`, onFail);
    }
    if (plugin && entry.name === plugin.name && entry.version && plugin.version && entry.version !== plugin.version) {
      onFail('plugin', `${rel} plugins[${idx}].version (${entry.version}) does not match plugin.json (${plugin.version})`);
    }
  }
}

/**
 * Validates the 6 canonical workflows, their .claude/commands/ parity mirrors,
 * and .claude-plugin/{plugin,marketplace}.json manifests.
 */
export function validateSlashCommandsAndPlugin(root, onFail) {
  for (const name of SLASH_COMMAND_NAMES) {
    const wfRel = `.agents/workflows/${name}.md`;
    const cmdRel = `.claude/commands/${name}.md`;
    const wfContent = validateWorkflowFile(root, wfRel, onFail);
    const cmdAbs = path.join(root, cmdRel);

    if (!fs.existsSync(cmdAbs)) {
      onFail('commands', `missing Claude command mirror: ${cmdRel}`);
      continue;
    }
    const cmdContent = fs.readFileSync(cmdAbs, 'utf8');
    if (wfContent !== null && cmdContent !== wfContent) {
      onFail('commands', `parity drift between ${wfRel} and ${cmdRel}`);
    }
  }

  const plugin = validatePluginJson(root, onFail);
  validateMarketplaceJson(root, plugin, onFail);
}
