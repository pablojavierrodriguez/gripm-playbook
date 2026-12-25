import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

import { SLASH_COMMAND_NAMES, WORKFLOW_FILES, CLAUDE_COMMAND_FILES } from '../scripts/lib/commands-plugin.mjs';
import {
  ANTIGRAVITY_PLUGIN_ALLOWED_FIELDS,
  getAntigravityPluginAgents,
  syncAntigravityPlugin,
  validateAntigravityPlugin,
} from '../scripts/lib/antigravity-plugin.mjs';
import { readLock } from '../scripts/lib/sync-classifier.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const INIT_CLI = path.join(ROOT, 'scripts', 'init.mjs');
const SYNC_CLI = path.join(ROOT, 'scripts', 'sync-playbook.mjs');

function createTempDir(prefix = 'pb-cmd-plugin-') {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

function sandboxRepo(mutate) {
  const dir = createTempDir('pb-cmd-validate-');
  for (const rel of ['scripts', 'docs', '.agents', '.claude', '.claude-plugin', 'agents', 'hooks', 'assets', 'skills', 'backlog', 'tests']) {
    const from = path.join(ROOT, rel);
    if (fs.existsSync(from)) {
      fs.cpSync(from, path.join(dir, rel), { recursive: true });
    }
  }
  for (const rel of ['package.json', '.playbook-manifest.json', 'plugin.json', 'hooks.json', 'AGENTS.md', 'CONTRIBUTING.md', 'CHANGELOG.md', 'README.md', 'llms.txt', '.locignore', '.gitignore']) {
    const from = path.join(ROOT, rel);
    if (fs.existsSync(from)) fs.copyFileSync(from, path.join(dir, rel));
  }
  mutate(dir);
  return dir;
}

function runValidator(dir) {
  try {
    const stdout = execFileSync(process.execPath, [path.join(dir, 'scripts', 'validate-repo.mjs')], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    return { code: 0, stdout };
  } catch (err) {
    if (err.status === undefined) throw err;
    return { code: err.status, stdout: `${err.stdout || ''}${err.stderr || ''}` };
  }
}

describe('Actionable slash commands & dual-mode documentation (PLAY-080)', () => {
  test('all 6 workflows exist in .agents/workflows/ and .claude/commands/ with byte parity and dual-mode docs', () => {
    assert.deepEqual(SLASH_COMMAND_NAMES, ['discover', 'refine', 'audit-ux', 'audit-health', 'qa-blind', 'ship']);

    const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, '.playbook-manifest.json'), 'utf8'));
    for (const rel of WORKFLOW_FILES) {
      assert.ok(manifest.core.includes(rel), `${rel} must be registered in .playbook-manifest.json core`);
    }
    assert.ok(manifest.core.includes('scripts/lib/commands-plugin.mjs'));

    for (const name of SLASH_COMMAND_NAMES) {
      const wfPath = path.join(ROOT, '.agents', 'workflows', `${name}.md`);
      const cmdPath = path.join(ROOT, '.claude', 'commands', `${name}.md`);
      assert.ok(fs.existsSync(wfPath), `Missing .agents/workflows/${name}.md`);
      assert.ok(fs.existsSync(cmdPath), `Missing .claude/commands/${name}.md`);

      const wf = fs.readFileSync(wfPath, 'utf8');
      const cmd = fs.readFileSync(cmdPath, 'utf8');
      assert.equal(cmd, wf, `.claude/commands/${name}.md must match .agents/workflows/${name}.md`);
      assert.match(wf.replace(/\r\n/g, '\n'), /^---\ndescription:\s*.+/);
      assert.match(wf, /Standalone Mode/i, `${name} must document Standalone Mode`);
      assert.match(wf, /Tracked Mode/i, `${name} must document Tracked Mode`);
      assert.ok(!/[—–]/.test(wf.replace(/`[^`]*`/g, '')), `${name} must not contain em-dash or en-dash`);
    }
  });
});

describe('Claude Code plugin and marketplace manifests (PLAY-080)', () => {
  test('.claude-plugin/plugin.json and marketplace.json are valid and reference existing paths', () => {
    const pluginPath = path.join(ROOT, '.claude-plugin', 'plugin.json');
    const marketPath = path.join(ROOT, '.claude-plugin', 'marketplace.json');
    assert.ok(fs.existsSync(pluginPath), 'plugin.json must exist');
    assert.ok(fs.existsSync(marketPath), 'marketplace.json must exist');

    const plugin = JSON.parse(fs.readFileSync(pluginPath, 'utf8'));
    const market = JSON.parse(fs.readFileSync(marketPath, 'utf8'));

    assert.equal(plugin.name, 'gripm-playbook');
    assert.match(plugin.version, /^\d+\.\d+\.\d+/);
    assert.ok(plugin.description && !/[—–]/.test(plugin.description));
    assert.ok(plugin.author && plugin.author.name);

    assert.ok(fs.existsSync(path.resolve(ROOT, plugin.skills)), 'plugin.skills path must exist');
    assert.ok(Array.isArray(plugin.commands) && plugin.commands.length === 6);
    for (const cmdRel of plugin.commands) {
      assert.ok(fs.existsSync(path.resolve(ROOT, cmdRel)), `plugin command missing on disk: ${cmdRel}`);
    }
    for (const expected of CLAUDE_COMMAND_FILES) {
      assert.ok(
        plugin.commands.some((p) => path.resolve(ROOT, p) === path.join(ROOT, expected)),
        `plugin.json commands must include ${expected}`,
      );
    }

    assert.equal(market.name, 'gripm-playbook');
    assert.ok(market.owner && market.owner.name);
    assert.ok(Array.isArray(market.plugins) && market.plugins.length >= 1);
    const entry = market.plugins.find((p) => p.name === 'gripm-playbook');
    assert.ok(entry, 'marketplace.json must list gripm-playbook');
    assert.equal(entry.source, './');
    assert.equal(entry.version, plugin.version);
    assert.ok(!/[—–]/.test(JSON.stringify(market)), 'marketplace.json must contain zero em/en-dashes');
  });
});

describe('init & sync installation of workflows and harness commands (PLAY-080)', () => {
  test('init --harness claude installs .agents/workflows/ and .claude/commands/, and sync preserves them', () => {
    const repo = createTempDir('pb-claude-cmds-');
    fs.writeFileSync(path.join(repo, 'package.json'), JSON.stringify({ name: 'claude-cmds-app' }), 'utf8');

    const initRes = spawnSync(process.execPath, [
      INIT_CLI, '--repo', repo, '--source', ROOT, '--harness', 'claude', '--roles', '--no-board', '--yes',
    ], { encoding: 'utf8' });
    assert.equal(initRes.status, 0, initRes.stderr || initRes.stdout);

    for (const name of SLASH_COMMAND_NAMES) {
      assert.ok(fs.existsSync(path.join(repo, '.agents', 'workflows', `${name}.md`)), `missing workflow ${name}`);
      assert.ok(fs.existsSync(path.join(repo, '.claude', 'commands', `${name}.md`)), `missing claude command ${name}`);
    }

    const lock = readLock(repo);
    assert.deepEqual(lock.harnesses, ['claude']);
    assert.ok(lock.files['.claude/commands/discover.md'], 'lockfile must track .claude/commands/');

    // Modify one command locally and confirm sync protects it while keeping others unchanged
    const editedPath = path.join(repo, '.claude', 'commands', 'discover.md');
    fs.writeFileSync(editedPath, `${fs.readFileSync(editedPath, 'utf8')}\n<!-- local edit -->\n`, 'utf8');

    const syncRes = spawnSync(process.execPath, [
      SYNC_CLI, '--repo', repo, '--source', ROOT, '--yes',
    ], { encoding: 'utf8' });
    assert.equal(syncRes.status, 1, 'protected local command edit should exit 1');
    assert.match(syncRes.stdout, /\.claude\/commands\/discover\.md/);
    assert.match(fs.readFileSync(editedPath, 'utf8'), /<!-- local edit -->/);

    fs.rmSync(repo, { recursive: true, force: true });
  });

  test('init --harnesses none installs .agents/workflows/ but never creates .claude/commands/ or .windsurf/', () => {
    const repo = createTempDir('pb-none-cmds-');
    fs.writeFileSync(path.join(repo, 'package.json'), JSON.stringify({ name: 'none-cmds-app' }), 'utf8');

    const res = spawnSync(process.execPath, [
      INIT_CLI, '--repo', repo, '--source', ROOT, '--harnesses', 'none', '--roles', '--no-board', '--yes',
    ], { encoding: 'utf8' });
    assert.equal(res.status, 0, res.stderr || res.stdout);

    for (const name of SLASH_COMMAND_NAMES) {
      assert.ok(fs.existsSync(path.join(repo, '.agents', 'workflows', `${name}.md`)));
    }
    assert.ok(!fs.existsSync(path.join(repo, '.claude')));
    assert.ok(!fs.existsSync(path.join(repo, '.windsurf')));

    fs.rmSync(repo, { recursive: true, force: true });
  });

  test('init --harness windsurf installs .windsurf/workflows/ without creating .claude/commands/', () => {
    const repo = createTempDir('pb-ws-cmds-');
    fs.writeFileSync(path.join(repo, 'package.json'), JSON.stringify({ name: 'ws-cmds-app' }), 'utf8');

    const res = spawnSync(process.execPath, [
      INIT_CLI, '--repo', repo, '--source', ROOT, '--harness', 'windsurf', '--roles', '--no-board', '--yes',
    ], { encoding: 'utf8' });
    assert.equal(res.status, 0, res.stderr || res.stdout);

    for (const name of SLASH_COMMAND_NAMES) {
      assert.ok(fs.existsSync(path.join(repo, '.windsurf', 'workflows', `${name}.md`)));
    }
    assert.ok(!fs.existsSync(path.join(repo, '.claude')));

    fs.rmSync(repo, { recursive: true, force: true });
  });
});

describe('validate-repo catches command drift and malformed plugin manifests (PLAY-080)', () => {
  test('fails when a .claude/commands/ file drifts from .agents/workflows/', () => {
    const dir = sandboxRepo((root) => {
      const cmd = path.join(root, '.claude', 'commands', 'ship.md');
      fs.writeFileSync(cmd, `${fs.readFileSync(cmd, 'utf8')}\n<!-- drifted -->\n`, 'utf8');
    });
    const { code, stdout } = runValidator(dir);
    assert.notEqual(code, 0);
    assert.match(stdout, /parity drift between \.agents\/workflows\/ship\.md and \.claude\/commands\/ship\.md/);
    fs.rmSync(dir, { recursive: true, force: true });
  });

  test('fails when a workflow lacks Tracked Mode or uses an em-dash', () => {
    const dir = sandboxRepo((root) => {
      const wf = path.join(root, '.agents', 'workflows', 'refine.md');
      const mutated = fs.readFileSync(wf, 'utf8').replace(/Tracked Mode/gi, 'Other Mode').replace(' - ', ' — ');
      fs.writeFileSync(wf, mutated, 'utf8');
      fs.writeFileSync(path.join(root, '.claude', 'commands', 'refine.md'), mutated, 'utf8');
    });
    const { code, stdout } = runValidator(dir);
    assert.notEqual(code, 0);
    assert.match(stdout, /must document both Standalone Mode and Tracked Mode/);
    assert.match(stdout, /unicode em-dash or en-dash/);
    fs.rmSync(dir, { recursive: true, force: true });
  });

  test('fails when .claude-plugin/plugin.json points to a missing path or marketplace version mismatches', () => {
    const dir = sandboxRepo((root) => {
      const p = path.join(root, '.claude-plugin', 'plugin.json');
      const plugin = JSON.parse(fs.readFileSync(p, 'utf8'));
      plugin.commands.push('./.claude/commands/non-existent.md');
      plugin.version = '9.9.9';
      fs.writeFileSync(p, JSON.stringify(plugin, null, 2), 'utf8');
    });
    const { code, stdout } = runValidator(dir);
    assert.notEqual(code, 0);
    assert.match(stdout, /points to missing path: \.\/\.claude\/commands\/non-existent\.md/);
    assert.match(stdout, /does not match plugin\.json \(9\.9\.9\)/);
    fs.rmSync(dir, { recursive: true, force: true });
  });

  test('fails when .claude-plugin/marketplace.json is malformed JSON', () => {
    const dir = sandboxRepo((root) => {
      fs.writeFileSync(path.join(root, '.claude-plugin', 'marketplace.json'), '{ invalid json', 'utf8');
    });
    const { code, stdout } = runValidator(dir);
    assert.notEqual(code, 0);
    assert.match(stdout, /\.claude-plugin\/marketplace\.json is not valid JSON/);
    fs.rmSync(dir, { recursive: true, force: true });
  });
});

describe('Antigravity native plugin packaging & validation (PLAY-096 / PLAY-100)', () => {
  test('plugin.json, assets/logo.svg, hooks.json, and agents/*.md are valid and rules/AGENTS.md is absent', () => {
    const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
    const manifestPath = path.join(ROOT, 'plugin.json');
    assert.ok(fs.existsSync(manifestPath), 'plugin.json must exist');

    const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
    for (const key of Object.keys(manifest)) {
      assert.ok(ANTIGRAVITY_PLUGIN_ALLOWED_FIELDS.has(key), `unsupported field in plugin.json: ${key}`);
    }
    assert.equal(manifest.name, 'gripm-playbook');
    assert.equal(manifest.displayName, 'Gripm Playbook');
    assert.equal(manifest.version, pkg.version);
    assert.equal(manifest.logo, 'assets/logo.svg');
    assert.ok(Array.isArray(manifest.suggestedPrompts) && manifest.suggestedPrompts.length === 3);
    assert.ok(!/[—–]/.test(JSON.stringify(manifest)), 'plugin.json must not contain em/en-dashes');

    const logoPath = path.join(ROOT, manifest.logo);
    assert.ok(fs.existsSync(logoPath), 'assets/logo.svg must exist');
    const svg = fs.readFileSync(logoPath, 'utf8');
    assert.match(svg, /viewBox="0 0 128 128"/);

    assert.ok(!fs.existsSync(path.join(ROOT, 'rules', 'AGENTS.md')), 'rules/AGENTS.md must not exist (Option A)');
    assert.ok(!fs.existsSync(path.join(ROOT, 'rules')), 'rules/ directory must not exist at root');

    const expectedAgents = getAntigravityPluginAgents();
    assert.equal(expectedAgents.length, 6);
    for (const agent of expectedAgents) {
      const actualPath = path.join(ROOT, agent.relativePath);
      assert.ok(fs.existsSync(actualPath), `missing bundled agent ${agent.relativePath}`);
      assert.equal(fs.readFileSync(actualPath, 'utf8'), agent.content);
    }

    const validationErrors = validateAntigravityPlugin(ROOT, null, { pkgVersion: pkg.version });
    assert.deepEqual(validationErrors, []);
    assert.ok(fs.existsSync(path.join(ROOT, '.claude-plugin', 'plugin.json')), '.claude-plugin/ must coexist cleanly');
  });

  test('syncAntigravityPlugin does not create rules/AGENTS.md and self-heals legacy rules/AGENTS.md', () => {
    const dir = createTempDir('pb-plugin-selfheal-');
    try {
      const legacyRulesDir = path.join(dir, 'rules');
      fs.mkdirSync(legacyRulesDir, { recursive: true });
      fs.writeFileSync(path.join(legacyRulesDir, 'AGENTS.md'), '# Legacy Router\n', 'utf8');

      const dryStats = syncAntigravityPlugin(dir, { dryRun: true });
      assert.equal(dryStats.removed, 1, 'dry-run must report legacy rules/AGENTS.md removal');
      assert.ok(fs.existsSync(path.join(legacyRulesDir, 'AGENTS.md')), 'dry-run must not mutate disk');

      const stats = syncAntigravityPlugin(dir);
      assert.equal(stats.agents.length, 6);
      assert.equal(stats.removed, 1);
      assert.ok(!fs.existsSync(path.join(dir, 'rules', 'AGENTS.md')), 'legacy rules/AGENTS.md must be removed');
      assert.ok(!fs.existsSync(legacyRulesDir), 'empty rules/ directory must be removed');

      const resync = syncAntigravityPlugin(dir);
      assert.equal(resync.created, 0);
      assert.equal(resync.removed, 0);
      assert.ok(!fs.existsSync(path.join(dir, 'rules', 'AGENTS.md')), 'syncAntigravityPlugin must never recreate rules/AGENTS.md');
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  test('fails when plugin.json has an unknown field, >3 prompts, or missing logo', () => {
    const dir = sandboxRepo((root) => {
      const p = path.join(root, 'plugin.json');
      const manifest = JSON.parse(fs.readFileSync(p, 'utf8'));
      manifest.commands = ['./.claude/commands/discover.md'];
      manifest.suggestedPrompts.push('Extra prompt 4');
      manifest.logo = 'assets/missing.svg';
      fs.writeFileSync(p, JSON.stringify(manifest, null, 2), 'utf8');
    });
    const { code, stdout } = runValidator(dir);
    assert.notEqual(code, 0);
    assert.match(stdout, /unsupported top-level field "commands"/);
    assert.match(stdout, /"suggestedPrompts" exceeds max 3 entries/);
    assert.match(stdout, /"logo" points to missing file: assets\/missing\.svg/);
    fs.rmSync(dir, { recursive: true, force: true });
  });

  test('fails when a stray rules/AGENTS.md exists in the plugin root', () => {
    const dir = sandboxRepo((root) => {
      const rulesDir = path.join(root, 'rules');
      fs.mkdirSync(rulesDir, { recursive: true });
      fs.writeFileSync(path.join(rulesDir, 'AGENTS.md'), '# Stray Global Rule\n', 'utf8');
    });
    try {
      const directErrors = validateAntigravityPlugin(dir);
      assert.ok(
        directErrors.some((msg) => /rules\/AGENTS\.md must not exist; rely on skills\/ and agents\/ progressive disclosure/.test(msg)),
        `expected validateAntigravityPlugin to reject stray rules/AGENTS.md, got: ${directErrors.join('; ')}`,
      );
      const { code, stdout } = runValidator(dir);
      assert.notEqual(code, 0);
      assert.match(stdout, /rules\/AGENTS\.md must not exist; rely on skills\/ and agents\/ progressive disclosure/);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  test('fails when bundled agents/ drifts from canonical .agents/ renderer', () => {
    const dir = sandboxRepo((root) => {
      const agentPath = path.join(root, 'agents', 'qa-auditor.md');
      fs.writeFileSync(agentPath, `${fs.readFileSync(agentPath, 'utf8')}\n<!-- drift -->\n`, 'utf8');
    });
    const { code, stdout } = runValidator(dir);
    assert.notEqual(code, 0);
    assert.match(stdout, /Drift detected in agents\/qa-auditor\.md/);
    fs.rmSync(dir, { recursive: true, force: true });
  });
});

describe('Antigravity opt-in lifecycle hooks & Marketplace readiness (PLAY-097)', () => {
  function runHook(scriptRel, payload) {
    const start = performance.now();
    const res = spawnSync(process.execPath, [path.join(ROOT, scriptRel)], {
      input: JSON.stringify(payload),
      encoding: 'utf8',
    });
    const elapsedMs = performance.now() - start;
    assert.equal(res.status, 0, res.stderr || res.stdout);
    return { output: JSON.parse(res.stdout.trim()), elapsedMs };
  }

  test('root hooks.json is opt-in (enabled: false), ships no PostToolUse/Stop, and is in package.json files', () => {
    const hooksPath = path.join(ROOT, 'hooks.json');
    assert.ok(fs.existsSync(hooksPath), 'hooks.json must exist at repository root');
    assert.ok(!fs.existsSync(path.join(ROOT, 'hooks', 'hooks.json')), 'hooks/hooks.json must not exist');

    const hooks = JSON.parse(fs.readFileSync(hooksPath, 'utf8'));
    assert.equal(hooks['gripm-playbook-session']?.enabled, false);
    assert.equal(hooks['gripm-playbook-safety-gate']?.enabled, false);
    for (const group of Object.values(hooks)) {
      assert.equal(group.PostToolUse, undefined, 'must not ship PostToolUse hooks');
      assert.equal(group.Stop, undefined, 'must not ship Stop hooks');
    }

    const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
    assert.ok(pkg.files.includes('hooks.json'), 'package.json files must include hooks.json');
    assert.ok(pkg.files.includes('hooks'), 'package.json files must include hooks');

    const marketplaceDoc = path.join(ROOT, 'docs', 'ANTIGRAVITY_MARKETPLACE.md');
    assert.ok(fs.existsSync(marketplaceDoc), 'docs/ANTIGRAVITY_MARKETPLACE.md must exist');
    assert.ok(!/[—–]/.test(fs.readFileSync(marketplaceDoc, 'utf8')), 'marketplace doc must not contain em/en-dashes');
  });

  test('SessionStart hook is a silent no-op outside Gripm/Playbook repos and injects 1 line inside them', () => {
    const unrelatedDir = createTempDir('pb-unrelated-');
    const trackedDir = createTempDir('pb-tracked-');
    fs.mkdirSync(path.join(trackedDir, '.gripm'), { recursive: true });

    const noop = runHook('hooks/session-start.mjs', {
      conversationId: 'conv-1',
      cwd: unrelatedDir,
      hookEventName: 'SessionStart',
    });
    assert.deepEqual(noop.output, {});

    const active = runHook('hooks/session-start.mjs', {
      conversationId: 'conv-2',
      workspacePaths: [trackedDir],
      hookEventName: 'SessionStart',
    });
    assert.equal(active.output.injectSteps?.length, 1);
    assert.match(active.output.injectSteps[0].systemMessage.systemMessage, /Gripm Playbook active/);
    assert.ok(!/[—–]/.test(JSON.stringify(active.output)));

    fs.rmSync(unrelatedDir, { recursive: true, force: true });
    fs.rmSync(trackedDir, { recursive: true, force: true });
  });

  test('PreToolUse hook returns force_ask on git push and deploy:prod, and {} otherwise', () => {
    const pushRes = runHook('hooks/pre-tool-use.mjs', {
      hookEventName: 'PreToolUse',
      toolCall: { id: 't1', name: 'run_command', args: { CommandLine: 'git push origin main' } },
    });
    assert.equal(pushRes.output.decision, 'force_ask');
    assert.match(pushRes.output.reason, /git push/);

    const deployRes = runHook('hooks/pre-tool-use.mjs', {
      hookEventName: 'PreToolUse',
      toolCall: { id: 't2', name: 'run_command', args: { CommandLine: 'npm run deploy:prod' } },
    });
    assert.equal(deployRes.output.decision, 'force_ask');
    assert.match(deployRes.output.reason, /deploy:prod/);

    const safeRes = runHook('hooks/pre-tool-use.mjs', {
      hookEventName: 'PreToolUse',
      toolCall: { id: 't3', name: 'run_command', args: { CommandLine: 'npm test' } },
    });
    assert.deepEqual(safeRes.output, {});

    const otherToolRes = runHook('hooks/pre-tool-use.mjs', {
      hookEventName: 'PreToolUse',
      toolCall: { id: 't4', name: 'read_file', args: { Path: 'README.md' } },
    });
    assert.deepEqual(otherToolRes.output, {});
  });

  test('validate-repo fails when hooks.json enables hooks by default or ships PostToolUse/Stop', () => {
    const dir = sandboxRepo((root) => {
      const hooksPath = path.join(root, 'hooks.json');
      const hooks = JSON.parse(fs.readFileSync(hooksPath, 'utf8'));
      hooks['gripm-playbook-session'].enabled = true;
      hooks['gripm-playbook-safety-gate'].PostToolUse = [];
      hooks['gripm-playbook-safety-gate'].Stop = [];
      fs.writeFileSync(hooksPath, JSON.stringify(hooks, null, 2), 'utf8');
    });
    const { code, stdout } = runValidator(dir);
    assert.notEqual(code, 0);
    assert.match(stdout, /must set "enabled": false by default/);
    assert.match(stdout, /must not ship PostToolUse hooks/);
    assert.match(stdout, /must not ship Stop hooks/);
    fs.rmSync(dir, { recursive: true, force: true });
  });
});

describe('Antigravity agent schema validation, portable Read First, and PreToolUse hardening (PLAY-101)', () => {
  function runPreToolUse(commandLine, toolName = 'run_command') {
    const res = spawnSync(process.execPath, [path.join(ROOT, 'hooks', 'pre-tool-use.mjs')], {
      input: JSON.stringify({
        hookEventName: 'PreToolUse',
        toolCall: { id: 't-play-101', name: toolName, args: { CommandLine: commandLine } },
      }),
      encoding: 'utf8',
    });
    assert.equal(res.status, 0, res.stderr || res.stdout);
    return JSON.parse(res.stdout.trim());
  }

  test('bundled agents/*.md use commandExecutionPolicy: off (never none), expanded pm-orchestrator tools, and portable Read First', () => {
    const agents = getAntigravityPluginAgents();
    assert.equal(agents.length, 6);

    for (const agent of agents) {
      const content = fs.readFileSync(path.join(ROOT, agent.relativePath), 'utf8');
      assert.ok(!/commandExecutionPolicy:\s*none\b/.test(content), `${agent.relativePath} must never declare commandExecutionPolicy: none`);
      assert.ok(!/\.agents\/skills\//.test(content), `${agent.relativePath} plugin-mode Read First must not require .agents/skills/`);
      assert.match(content, /Bundled skill `/, `${agent.relativePath} plugin-mode Read First must reference bundled skills`);
    }

    const pd = fs.readFileSync(path.join(ROOT, 'agents', 'product-designer.md'), 'utf8');
    const mr = fs.readFileSync(path.join(ROOT, 'agents', 'market-researcher.md'), 'utf8');
    assert.match(pd, /commandExecutionPolicy:\s*off\b/);
    assert.match(mr, /commandExecutionPolicy:\s*off\b/);

    const pm = fs.readFileSync(path.join(ROOT, 'agents', 'pm-orchestrator.md'), 'utf8');
    assert.match(pm, /tools:\s*\[[^\]]*\bask_question\b[^\]]*\]/);
    assert.match(pm, /tools:\s*\[[^\]]*\bmanage_subagents\b[^\]]*\]/);
    assert.match(pm, /tools:\s*\[[^\]]*\bsearch_web\b[^\]]*\]/);
    assert.match(pm, /`AGENTS\.md` \(when present in workspace\)/);
  });

  test('validateAntigravityPlugin and validate-repo reject commandExecutionPolicy: none and unknown skills non-circularly', () => {
    const dir = sandboxRepo((root) => {
      const pdPath = path.join(root, 'agents', 'product-designer.md');
      const mutatedPd = fs.readFileSync(pdPath, 'utf8')
        .replace('commandExecutionPolicy: off', 'commandExecutionPolicy: none')
        .replace('skills: [product-designer]', 'skills: [non-existent-skill]');
      fs.writeFileSync(pdPath, mutatedPd, 'utf8');
    });
    try {
      const directErrors = validateAntigravityPlugin(dir);
      assert.ok(
        directErrors.some((msg) => /commandExecutionPolicy.*off\|auto\|eager\|sandbox/.test(msg)),
        `expected commandExecutionPolicy schema error, got: ${directErrors.join('; ')}`,
      );
      assert.ok(
        directErrors.some((msg) => /missing skill "skills\/non-existent-skill\/SKILL\.md"/.test(msg)),
        `expected missing skill schema error, got: ${directErrors.join('; ')}`,
      );

      const { code, stdout } = runValidator(dir);
      assert.notEqual(code, 0);
      assert.match(stdout, /commandExecutionPolicy.*off\|auto\|eager\|sandbox/);
      assert.match(stdout, /missing skill "skills\/non-existent-skill\/SKILL\.md"/);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  test('PreToolUse hook guards git push and git commit with short/long flags and allows safe commands', () => {
    const guardedPush = [
      'git --no-pager push origin main',
      'git -c core.autocrlf=false push',
      'git --git-dir=.git push',
      'git --git-dir .git -C . push origin dev',
    ];
    for (const cmd of guardedPush) {
      const out = runPreToolUse(cmd);
      assert.equal(out.decision, 'force_ask', `expected force_ask for: ${cmd}`);
      assert.match(out.reason, /git push/);
    }

    const guardedCommit = [
      'git commit -m "fix: y"',
      'git --git-dir=.git commit -m "feat: x"',
      'git -c user.name="Test User" --no-pager commit -m "chore: z"',
      'git --work-tree /tmp/repo commit -m "docs: w"',
    ];
    for (const cmd of guardedCommit) {
      const out = runPreToolUse(cmd);
      assert.equal(out.decision, 'force_ask', `expected force_ask for: ${cmd}`);
      assert.match(out.reason, /git commit/);
    }

    const safeCommands = [
      'git status',
      'git diff',
      'npm test',
      'echo "git push"',
    ];
    for (const cmd of safeCommands) {
      const out = runPreToolUse(cmd);
      assert.deepEqual(out, {}, `expected {} for safe command: ${cmd}`);
    }
  });

  test('ADR-001, docs/adr/README.md, and docs/ANTIGRAVITY_MARKETPLACE.md exist with zero em/en-dashes', () => {
    const adrIndex = fs.readFileSync(path.join(ROOT, 'docs', 'adr', 'README.md'), 'utf8');
    const adr001 = fs.readFileSync(path.join(ROOT, 'docs', 'adr', 'ADR-001-antigravity-plugin-agent-schema-and-boundaries.md'), 'utf8');
    const marketplace = fs.readFileSync(path.join(ROOT, 'docs', 'ANTIGRAVITY_MARKETPLACE.md'), 'utf8');

    for (const [label, text] of [['docs/adr/README.md', adrIndex], ['ADR-001', adr001], ['ANTIGRAVITY_MARKETPLACE.md', marketplace]]) {
      assert.ok(!/[—–]/.test(text), `${label} must contain zero em-dash or en-dash`);
    }
    assert.match(adrIndex, /ADR-001/);
    assert.match(marketplace, /ADR-001/);
    assert.match(marketplace, /git commit/);
  });
});
