import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

import {
  parametrizeAgentsMd,
  renderAdapters,
  renderOpenCodeConfig,
  mergeOpenCodeConfig,
} from '../scripts/lib/adapters.mjs';
import { renderAntigravityAgents } from '../scripts/lib/harness-templates.mjs';
import { detectDefaultTier, resolveTierAndPreset } from '../scripts/lib/selection.mjs';
import { readLock } from '../scripts/lib/sync-classifier.mjs';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const INIT_CLI = path.join(REPO_ROOT, 'scripts', 'init.mjs');
const SYNC_CLI = path.join(REPO_ROOT, 'scripts', 'sync-playbook.mjs');
const BASE_AGENTS_MD = fs.readFileSync(path.join(REPO_ROOT, 'AGENTS.md'), 'utf8');

function makeTempDir(prefix = 'pb-tiers-') {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

describe('Governance tier defaults and preset mapping (PLAY-078)', () => {
  test('detectDefaultTier defaults to lite for standalone repos and standard when board/tasks exist', () => {
    const standalone = makeTempDir('pb-tier-standalone-');
    assert.equal(detectDefaultTier(standalone, {}), 'lite');

    const withBoardDep = makeTempDir('pb-tier-boarddep-');
    assert.equal(detectDefaultTier(withBoardDep, { '@gripm/board': '^1.0.0' }), 'standard');

    const withTasksDir = makeTempDir('pb-tier-tasks-');
    fs.mkdirSync(path.join(withTasksDir, 'backlog', 'tasks'), { recursive: true });
    assert.equal(detectDefaultTier(withTasksDir, {}), 'standard');

    const withBoardCfg = makeTempDir('pb-tier-cfg-');
    fs.mkdirSync(path.join(withBoardCfg, '.gripm'), { recursive: true });
    fs.writeFileSync(path.join(withBoardCfg, '.gripm', 'config.json'), JSON.stringify({ theme: 'dark' }), 'utf8');
    assert.equal(detectDefaultTier(withBoardCfg, {}), 'standard');

    // Saved lockfile tier takes precedence over directory signals (idempotency)
    assert.equal(detectDefaultTier(withTasksDir, {}, { tier: 'lite' }), 'lite');
    assert.equal(detectDefaultTier(standalone, {}, { tier: 'strict' }), 'strict');

    for (const dir of [standalone, withBoardDep, withTasksDir, withBoardCfg]) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  test('resolveTierAndPreset supports --tier and --preset aliases with backward compatibility', () => {
    assert.deepEqual(resolveTierAndPreset({ tier: 'lite' }), { tier: 'lite', preset: 'pragmatic' });
    assert.deepEqual(resolveTierAndPreset({ tier: 'standard' }), { tier: 'standard', preset: 'pragmatic' });
    assert.deepEqual(resolveTierAndPreset({ tier: 'strict' }), { tier: 'strict', preset: 'strict' });
    assert.deepEqual(resolveTierAndPreset({ preset: 'minimal' }), { tier: 'lite', preset: 'pragmatic' });
    assert.deepEqual(resolveTierAndPreset({ preset: 'full' }), { tier: 'strict', preset: 'strict' });
    assert.deepEqual(resolveTierAndPreset({ preset: 'lite' }), { tier: 'lite', preset: 'pragmatic' });
    assert.deepEqual(resolveTierAndPreset({ preset: 'standard' }), { tier: 'standard', preset: 'pragmatic' });
    assert.deepEqual(resolveTierAndPreset({ preset: 'strict' }), { tier: 'strict', preset: 'strict' });
    assert.deepEqual(resolveTierAndPreset({ preset: 'pragmatic', detectedTier: 'lite' }), { tier: 'lite', preset: 'pragmatic' });
    assert.deepEqual(resolveTierAndPreset({ tier: 'strict', preset: 'pragmatic' }), { tier: 'strict', preset: 'pragmatic' });
  });
});

describe('Tier-aware AGENTS.md and harness adapters rendering (PLAY-078)', () => {
  test('lite tier AGENTS.md and adapters omit mandatory backlog/tasks/ paperwork and respect commitLanguage', () => {
    const agents = parametrizeAgentsMd(BASE_AGENTS_MD, {
      projectName: 'lite-app',
      language: 'es',
      techStack: { Frontend: 'React' },
      tier: 'lite',
      commitLanguage: 'es',
    });

    assert.match(agents, /Governance Tier: lite/);
    assert.match(agents, /Zero Mandatory Backlog Paperwork/);
    assert.match(agents, /Do \*\*not\*\* require creating files in `backlog\/tasks\/`/);
    assert.match(agents, /playbook verify/);
    assert.match(agents, /audit-ux/);
    assert.match(agents, /check-loc/);
    assert.match(agents, /audit-repo/);
    assert.match(agents, /commitLanguage: es/);
    assert.ok(!agents.includes('**100% in imperative English**'), 'lite with es must not demand 100% English commits');
    assert.ok(!/[—–]/.test(agents.replace(/`[^`]*`/g, '')), 'rendered AGENTS.md prose must contain zero em-dash or en-dash');

    const files = renderAdapters('lite-app', ['cursor', 'claude'], { tier: 'lite', commitLanguage: 'bilingual' });
    const claude = files.find((f) => f.relativePath === 'CLAUDE.md').content;
    const cursorFw = files.find((f) => f.relativePath === '.cursor/rules/gripm-framework.mdc').content;
    const cursorGit = files.find((f) => f.relativePath === '.cursor/rules/git-workflow.mdc').content;

    assert.match(claude, /`lite` tier/);
    assert.match(claude, /zero mandatory `backlog\/tasks\/` creation/);
    assert.match(claude, /commitLanguage: bilingual/);
    assert.match(cursorFw, /lite tier/);
    assert.match(cursorFw, /Zero mandatory `backlog\/tasks\/` creation/);
    assert.match(cursorGit, /both English and Spanish descriptions are allowed/);
    assert.match(cursorGit, /No mandatory `dev -> main` release ceremony/);
    for (const f of files) {
      assert.ok(!/[—–]/.test(f.content), `${f.relativePath} must contain zero em-dash or en-dash`);
    }
  });

  test('standard tier connects backlog/tasks/ pragmatically and respects configured commitLanguage', () => {
    const agents = parametrizeAgentsMd(BASE_AGENTS_MD, {
      projectName: 'std-app',
      language: 'es',
      techStack: {},
      tier: 'standard',
      commitLanguage: 'es',
    });

    assert.match(agents, /Governance Tier: standard/);
    assert.match(agents, /Pragmatic Agile Delivery Flow/);
    assert.match(agents, /backlog\/tasks\//);
    assert.match(agents, /Mode 1 \(Fast-Track\)/);
    assert.match(agents, /commitLanguage: es/);
    assert.ok(!/[—–]/.test(agents.replace(/`[^`]*`/g, '')));

    const files = renderAdapters('std-app', ['cursor', 'claude'], { tier: 'standard', commitLanguage: 'es' });
    const claude = files.find((f) => f.relativePath === 'CLAUDE.md').content;
    const cursorGit = files.find((f) => f.relativePath === '.cursor/rules/git-workflow.mdc').content;
    assert.match(claude, /`standard` tier/);
    assert.match(claude, /gate-qa/);
    assert.match(cursorGit, /Spanish or English descriptions are allowed/);
    for (const f of files) {
      assert.ok(!/[—–]/.test(f.content));
    }
  });

  test('strict tier enforces enterprise gates, dev -> main ceremony, and 100% English commits', () => {
    const agents = parametrizeAgentsMd(BASE_AGENTS_MD, {
      projectName: 'ent-app',
      language: 'es',
      techStack: {},
      tier: 'strict',
      commitLanguage: 'es',
    });

    assert.match(agents, /Governance Tier: strict/);
    assert.match(agents, /Gate R1 Refinement/);
    assert.match(agents, /audit --strict/);
    assert.match(agents, /check-loc --strict/);
    assert.match(agents, /dev -> main/);
    assert.match(agents, /\*\*100% in imperative English\*\*/);
    assert.ok(!/[—–]/.test(agents.replace(/`[^`]*`/g, '')));

    const files = renderAdapters('ent-app', ['cursor', 'claude'], { tier: 'strict', commitLanguage: 'es' });
    const claude = files.find((f) => f.relativePath === 'CLAUDE.md').content;
    const cursorFw = files.find((f) => f.relativePath === '.cursor/rules/gripm-framework.mdc').content;
    const cursorGit = files.find((f) => f.relativePath === '.cursor/rules/git-workflow.mdc').content;

    assert.match(claude, /`strict` tier/);
    assert.match(claude, /\*\*100% in imperative English\*\*/);
    assert.match(cursorFw, /strict tier/);
    assert.match(cursorFw, /audit:ux:strict/);
    assert.match(cursorGit, /100% in imperative English/);
    assert.match(cursorGit, /Mandatory `dev -> main` release ceremony/);
    for (const f of files) {
      assert.ok(!/[—–]/.test(f.content));
    }
  });
});

describe('CLI init & sync tier persistence (PLAY-078)', () => {
  test('standalone init defaults to lite tier, skips backlog/tasks with --no-board, and persists lockfile state', () => {
    const tmp = makeTempDir('pb-init-lite-');
    fs.writeFileSync(path.join(tmp, 'package.json'), JSON.stringify({ name: 'lite-cli-app' }), 'utf8');

    const res = spawnSync(process.execPath, [
      INIT_CLI,
      '--repo', tmp,
      '--source', REPO_ROOT,
      '--lang', 'es',
      '--harness', 'claude',
      '--harness', 'cursor',
      '--no-board',
      '--yes',
    ], { encoding: 'utf8' });

    assert.equal(res.status, 0, `Init failed: ${res.stderr || res.stdout}`);
    assert.ok(!fs.existsSync(path.join(tmp, 'backlog', 'tasks')), 'lite --no-board must not create backlog/tasks/');

    const agents = fs.readFileSync(path.join(tmp, 'AGENTS.md'), 'utf8');
    assert.match(agents, /Governance Tier: lite/);
    assert.match(agents, /commitLanguage: es/);

    const lock = readLock(tmp);
    assert.equal(lock.tier, 'lite');
    assert.equal(lock.commitLanguage, 'es');

    // Subsequent sync preserves tier & commitLanguage in lockfile
    const syncRes = spawnSync(process.execPath, [SYNC_CLI, '--repo', tmp, '--source', REPO_ROOT, '--yes'], {
      encoding: 'utf8',
    });
    assert.equal(syncRes.status, 0, `Sync failed: ${syncRes.stderr || syncRes.stdout}`);
    const lockAfter = readLock(tmp);
    assert.equal(lockAfter.tier, 'lite');
    assert.equal(lockAfter.commitLanguage, 'es');

    fs.rmSync(tmp, { recursive: true, force: true });
  });

  test('init defaults to standard when @gripm/board is present and supports --preset minimal / full', () => {
    const boardRepo = makeTempDir('pb-init-std-');
    fs.writeFileSync(
      path.join(boardRepo, 'package.json'),
      JSON.stringify({ name: 'board-cli-app', dependencies: { '@gripm/board': '^1.0.0' } }),
      'utf8',
    );
    const stdRes = spawnSync(process.execPath, [INIT_CLI, '--repo', boardRepo, '--source', REPO_ROOT, '--yes'], {
      encoding: 'utf8',
    });
    assert.equal(stdRes.status, 0, stdRes.stderr || stdRes.stdout);
    const stdCfg = JSON.parse(fs.readFileSync(path.join(boardRepo, '.gripm', 'config.json'), 'utf8'));
    assert.equal(stdCfg.tier, 'standard');
    assert.equal(stdCfg.audit.strict, false);

    const strictRepo = makeTempDir('pb-init-strict-');
    fs.writeFileSync(path.join(strictRepo, 'package.json'), JSON.stringify({ name: 'strict-cli-app' }), 'utf8');
    const strictRes = spawnSync(process.execPath, [
      INIT_CLI, '--repo', strictRepo, '--source', REPO_ROOT, '--preset', 'full', '--lang', 'es', '--yes',
    ], { encoding: 'utf8' });
    assert.equal(strictRes.status, 0, strictRes.stderr || strictRes.stdout);
    const strictCfg = JSON.parse(fs.readFileSync(path.join(strictRepo, '.gripm', 'config.json'), 'utf8'));
    assert.equal(strictCfg.tier, 'strict');
    assert.equal(strictCfg.preset, 'strict');
    assert.equal(strictCfg.commitLanguage, 'en');
    assert.equal(strictCfg.audit.strict, true);

    const minimalRepo = makeTempDir('pb-init-min-');
    fs.writeFileSync(path.join(minimalRepo, 'package.json'), JSON.stringify({ name: 'min-cli-app' }), 'utf8');
    const minRes = spawnSync(process.execPath, [
      INIT_CLI, '--repo', minimalRepo, '--source', REPO_ROOT, '--preset', 'minimal', '--no-board', '--yes',
    ], { encoding: 'utf8' });
    assert.equal(minRes.status, 0, minRes.stderr || minRes.stdout);
    assert.equal(readLock(minimalRepo).tier, 'lite');

    for (const dir of [boardRepo, strictRepo, minimalRepo]) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  test('init exits 2 on invalid --tier or --commit-lang', () => {
    const badTier = spawnSync(process.execPath, [INIT_CLI, '--tier', 'ultra', '--yes'], { encoding: 'utf8' });
    assert.equal(badTier.status, 2);
    assert.match(badTier.stderr, /Unknown tier "ultra"/);

    const badLang = spawnSync(process.execPath, [INIT_CLI, '--commit-lang', 'fr', '--yes'], { encoding: 'utf8' });
    assert.equal(badLang.status, 2);
    assert.match(badLang.stderr, /Unknown commit language "fr"/);
  });
});

describe('VS Code Copilot, OpenCode, and no-harness adapters (PLAY-062)', () => {
  test('renderAdapters generates concise tier-aware .github/copilot-instructions.md without duplicating rules', () => {
    const files = renderAdapters('copilot-app', ['vscode-copilot'], {
      tier: 'lite',
      commitLanguage: 'en',
      stacks: ['react'],
    });
    assert.equal(files.length, 1);
    const copilot = files[0];
    assert.equal(copilot.relativePath, '.github/copilot-instructions.md');
    assert.match(copilot.content, /\[AGENTS\.md\]\(\.\.\/AGENTS\.md\)/);
    assert.match(copilot.content, /\.agents\/skills\//);
    assert.match(copilot.content, /\.agents\/stacks\/react\/STACK\.md/);
    assert.match(copilot.content, /npx -y @gripm\/playbook verify/);
    assert.ok(!copilot.content.includes('Refinement Gate (R1)'), 'must not duplicate full governance rule bodies');
    assert.ok(!/[—–]/.test(copilot.content), 'must contain zero em-dash or en-dash');

    const strictFiles = renderAdapters('copilot-ent', ['copilot'], {
      tier: 'strict',
      commitLanguage: 'es',
      stacks: [],
    });
    const strictCopilot = strictFiles[0].content;
    assert.match(strictCopilot, /`strict`/);
    assert.match(strictCopilot, /npx -y @gripm\/playbook gate <TASK-ID>/);
    assert.match(strictCopilot, /npx -y @gripm\/playbook audit --strict/);
    assert.match(strictCopilot, /100% in imperative English/);
    assert.ok(!/[—–]/.test(strictCopilot));
  });

  test('renderOpenCodeConfig and mergeOpenCodeConfig preserve existing user config non-destructively', () => {
    const fresh = renderOpenCodeConfig({ tier: 'standard', stacks: ['react'] });
    assert.equal(fresh.$schema, 'https://opencode.ai/config.json');
    assert.ok(fresh.instructions.includes('.agents/rules/*.md'));
    assert.ok(fresh.instructions.includes('.agents/skills/**/SKILL.md'));
    assert.ok(fresh.instructions.includes('.agents/TEAM_PLAYBOOK.md'));
    assert.ok(fresh.instructions.includes('.agents/STATE_MACHINE.md'));
    assert.ok(fresh.instructions.includes('.agents/stacks/react/STACK.md'));
    assert.ok(!fresh.instructions.includes('AGENTS.md'), 'AGENTS.md is already canonical in OpenCode');

    const existing = JSON.stringify({
      model: 'anthropic/claude-sonnet-4-5',
      theme: 'opencode',
      mcp: { custom: { type: 'local', command: ['node', 'mcp.js'] } },
      instructions: ['CONTRIBUTING.md', '.agents/rules/*.md'],
    }, null, 2);

    const merged = mergeOpenCodeConfig(existing, { tier: 'lite', stacks: [] });
    assert.equal(merged.ok, true);
    assert.equal(merged.changed, true);
    assert.equal(merged.config.$schema, 'https://opencode.ai/config.json');
    assert.equal(merged.config.model, 'anthropic/claude-sonnet-4-5');
    assert.equal(merged.config.theme, 'opencode');
    assert.deepEqual(merged.config.mcp, { custom: { type: 'local', command: ['node', 'mcp.js'] } });
    assert.equal(merged.config.instructions[0], 'CONTRIBUTING.md');
    assert.equal(merged.config.instructions.filter((x) => x === '.agents/rules/*.md').length, 1);
    assert.ok(merged.config.instructions.includes('.agents/skills/**/SKILL.md'));
    assert.ok(!merged.config.instructions.includes('.agents/TEAM_PLAYBOOK.md'));

    // Second merge is a no-op
    const second = mergeOpenCodeConfig(merged.content, { tier: 'lite', stacks: [] });
    assert.equal(second.ok, true);
    assert.equal(second.changed, false);

    // Invalid JSON is rejected safely
    const invalid = mergeOpenCodeConfig('{ not-json', { tier: 'standard' });
    assert.equal(invalid.ok, false);
  });

  test('CLI init installs copilot and opencode adapters and merges existing opencode.json', () => {
    const tmp = makeTempDir('pb-copilot-opencode-');
    fs.writeFileSync(
      path.join(tmp, 'package.json'),
      JSON.stringify({ name: 'multi-harness-app', dependencies: { react: '^18.2.0' } }),
      'utf8',
    );
    fs.writeFileSync(
      path.join(tmp, 'opencode.json'),
      JSON.stringify({
        model: 'openai/gpt-5',
        instructions: ['docs/local-guide.md'],
      }, null, 2),
      'utf8',
    );

    const res = spawnSync(process.execPath, [
      INIT_CLI,
      '--repo', tmp,
      '--source', REPO_ROOT,
      '--harnesses', 'copilot,opencode',
      '--no-board',
      '--yes',
    ], { encoding: 'utf8' });

    assert.equal(res.status, 0, `Init failed: ${res.stderr || res.stdout}`);
    assert.ok(fs.existsSync(path.join(tmp, '.github/copilot-instructions.md')));
    assert.ok(!fs.existsSync(path.join(tmp, 'CLAUDE.md')));
    assert.ok(!fs.existsSync(path.join(tmp, '.cursor')));

    const copilot = fs.readFileSync(path.join(tmp, '.github/copilot-instructions.md'), 'utf8');
    assert.match(copilot, /\[AGENTS\.md\]\(\.\.\/AGENTS\.md\)/);
    assert.match(copilot, /\.agents\/stacks\/react\/STACK\.md/);

    const opencode = JSON.parse(fs.readFileSync(path.join(tmp, 'opencode.json'), 'utf8'));
    assert.equal(opencode.$schema, 'https://opencode.ai/config.json');
    assert.equal(opencode.model, 'openai/gpt-5');
    assert.ok(opencode.instructions.includes('docs/local-guide.md'));
    assert.ok(opencode.instructions.includes('.agents/rules/*.md'));
    assert.ok(opencode.instructions.includes('.agents/skills/**/SKILL.md'));
    assert.ok(opencode.instructions.includes('.agents/stacks/react/STACK.md'));

    const lock = readLock(tmp);
    assert.deepEqual(lock.harnesses, ['copilot', 'opencode']);

    fs.rmSync(tmp, { recursive: true, force: true });
  });

  test('CLI init with --harnesses none persists harnesses: [] and never falls back to antigravity across init or sync', () => {
    const tmp = makeTempDir('pb-no-harness-');
    fs.writeFileSync(path.join(tmp, 'package.json'), JSON.stringify({ name: 'no-harness-app' }), 'utf8');

    const res1 = spawnSync(process.execPath, [
      INIT_CLI,
      '--repo', tmp,
      '--source', REPO_ROOT,
      '--harnesses', 'none',
      '--no-board',
      '--yes',
    ], { encoding: 'utf8' });

    assert.equal(res1.status, 0, `Init failed: ${res1.stderr || res1.stdout}`);
    assert.match(res1.stdout, /none selected \(0 harness adapters installed\)/);
    assert.ok(fs.existsSync(path.join(tmp, 'AGENTS.md')));
    assert.ok(!fs.existsSync(path.join(tmp, 'CLAUDE.md')));
    assert.ok(!fs.existsSync(path.join(tmp, '.cursor')));
    assert.ok(!fs.existsSync(path.join(tmp, '.github/copilot-instructions.md')));
    assert.ok(!fs.existsSync(path.join(tmp, 'opencode.json')));

    const lock1 = readLock(tmp);
    assert.deepEqual(lock1.harnesses, []);

    // Subsequent sync MUST preserve harnesses: [] and never fall back to antigravity
    const syncRes = spawnSync(process.execPath, [
      SYNC_CLI,
      '--repo', tmp,
      '--source', REPO_ROOT,
      '--yes',
    ], { encoding: 'utf8' });
    assert.equal(syncRes.status, 0, `Sync failed: ${syncRes.stderr || syncRes.stdout}`);
    assert.deepEqual(readLock(tmp).harnesses, []);

    // Subsequent init with omitted --harnesses MUST still preserve harnesses: []
    const res2 = spawnSync(process.execPath, [
      INIT_CLI,
      '--repo', tmp,
      '--source', REPO_ROOT,
      '--no-board',
      '--yes',
    ], { encoding: 'utf8' });
    assert.equal(res2.status, 0, `Re-init failed: ${res2.stderr || res2.stdout}`);
    assert.match(res2.stdout, /none selected \(0 harness adapters installed\)/);
    assert.deepEqual(readLock(tmp).harnesses, []);

    fs.rmSync(tmp, { recursive: true, force: true });
  });

  test('CLI init with omitted --harnesses defaults to antigravity on fresh repo and reads legacy .playbook-lock.json harnesses: []', () => {
    const fresh = makeTempDir('pb-omitted-harness-');
    fs.writeFileSync(path.join(fresh, 'package.json'), JSON.stringify({ name: 'omitted-app' }), 'utf8');

    const resFresh = spawnSync(process.execPath, [
      INIT_CLI,
      '--repo', fresh,
      '--source', REPO_ROOT,
      '--no-board',
      '--yes',
    ], { encoding: 'utf8' });
    assert.equal(resFresh.status, 0, resFresh.stderr || resFresh.stdout);
    assert.deepEqual(readLock(fresh).harnesses, ['antigravity']);

    const legacy = makeTempDir('pb-legacy-no-harness-');
    fs.writeFileSync(path.join(legacy, 'package.json'), JSON.stringify({ name: 'legacy-none-app' }), 'utf8');
    fs.writeFileSync(path.join(legacy, '.playbook-lock.json'), JSON.stringify({
      version: '2.10.0',
      harnesses: [],
      files: {},
      customizations: [],
    }), 'utf8');
    assert.deepEqual(readLock(legacy).harnesses, []);

    const resLegacy = spawnSync(process.execPath, [
      INIT_CLI,
      '--repo', legacy,
      '--source', REPO_ROOT,
      '--no-board',
      '--yes',
    ], { encoding: 'utf8' });
    assert.equal(resLegacy.status, 0, resLegacy.stderr || resLegacy.stdout);
    assert.deepEqual(readLock(legacy).harnesses, []);

    fs.rmSync(fresh, { recursive: true, force: true });
    fs.rmSync(legacy, { recursive: true, force: true });
  });
});

function parseFrontmatterBlock(content) {
  const normalized = content.replace(/\r\n/g, '\n');
  assert.ok(normalized.startsWith('---\n'), 'file must begin with YAML frontmatter');
  const end = normalized.indexOf('\n---', 4);
  assert.ok(end !== -1, 'file must close YAML frontmatter');
  const raw = normalized.slice(4, end);
  const fields = {};
  for (const line of raw.split('\n')) {
    const idx = line.indexOf(':');
    if (idx === -1) continue;
    const key = line.slice(0, idx).trim();
    const val = line.slice(idx + 1).trim();
    fields[key] = val;
  }
  return fields;
}

describe('Native Claude sub-agents, Windsurf adapter, and 7-mode harness matrix (PLAY-079)', () => {
  test('claude harness renders CLAUDE.md plus 4 .claude/agents/*.md with role-scoped YAML frontmatter and tier alignment', () => {
    for (const tier of ['lite', 'standard', 'strict']) {
      const files = renderAdapters('claude-app', ['claude'], { tier, commitLanguage: 'es' });
      const paths = files.map((f) => f.relativePath).sort();
      assert.deepEqual(paths, [
        '.claude/agents/market-researcher.md',
        '.claude/agents/principal-engineer.md',
        '.claude/agents/product-designer.md',
        '.claude/agents/qa-auditor.md',
        'CLAUDE.md',
      ]);

      const claudeMd = files.find((f) => f.relativePath === 'CLAUDE.md').content;
      assert.match(claudeMd, /\.claude\/agents\//);
      assert.ok(!/[—–]/.test(claudeMd));

      const pe = files.find((f) => f.relativePath === '.claude/agents/principal-engineer.md').content;
      const qa = files.find((f) => f.relativePath === '.claude/agents/qa-auditor.md').content;
      const pd = files.find((f) => f.relativePath === '.claude/agents/product-designer.md').content;
      const mr = files.find((f) => f.relativePath === '.claude/agents/market-researcher.md').content;

      const peFm = parseFrontmatterBlock(pe);
      assert.equal(peFm.name, 'principal-engineer');
      assert.ok(peFm.description.length > 20);
      assert.match(peFm.tools, /\bRead\b/);
      assert.match(peFm.tools, /\bEdit\b/);
      assert.match(peFm.tools, /\bWrite\b/);
      assert.match(peFm.tools, /\bBash\b/);
      assert.match(pe, /\.agents\/skills\/principal-engineer\/SKILL\.md/);

      const qaFm = parseFrontmatterBlock(qa);
      assert.equal(qaFm.name, 'qa-auditor');
      assert.ok(qaFm.description.length > 20);
      assert.match(qaFm.tools, /\bRead\b/);
      assert.match(qaFm.tools, /\bGrep\b/);
      assert.match(qaFm.tools, /\bGlob\b/);
      assert.match(qaFm.tools, /\bBash\b/);
      assert.ok(!/\b(Edit|Write)\b/.test(qaFm.tools), 'qa-auditor must not have source editing tools');
      assert.match(qa, /\.agents\/skills\/qa-auditor\/SKILL\.md/);
      assert.match(qa, /\.agents\/skills\/code-level-ux-auditor\/SKILL\.md/);

      const pdFm = parseFrontmatterBlock(pd);
      assert.equal(pdFm.name, 'product-designer');
      assert.ok(pdFm.description.length > 20);
      assert.match(pdFm.tools, /\bRead\b/);
      assert.match(pd, /\.agents\/skills\/product-designer\/SKILL\.md/);

      const mrFm = parseFrontmatterBlock(mr);
      assert.equal(mrFm.name, 'market-researcher');
      assert.ok(mrFm.description.length > 20);
      assert.match(mrFm.tools, /\bRead\b/);
      assert.match(mrFm.tools, /\bWebSearch\b/);
      assert.match(mrFm.tools, /\bWebFetch\b/);
      assert.ok(!/\b(Edit|Write|Bash)\b/.test(mrFm.tools), 'market-researcher must stay read/web-only');
      assert.match(mr, /\.agents\/skills\/market-researcher\/SKILL\.md/);
      assert.match(mr, /^- Deliver the `\[RESEARCH\]` brief/m, 'market-researcher researchOutput must be a normal bullet, not a code block');
      assert.ok(!/^ {4,}- Deliver the `\[RESEARCH\]` brief/m.test(mr), 'market-researcher must not indent researchOutput as a Markdown code block');

      if (tier === 'lite') {
        assert.match(pe, /Standalone Mode/);
        assert.match(qa, /playbook verify/);
      } else if (tier === 'standard') {
        assert.match(pe, /playbook gate start/);
        assert.match(qa, /playbook gate <TASK-ID>/);
      } else {
        assert.match(pe, /Gate R1/);
        assert.match(qa, /playbook gate <TASK-ID> --strict/);
      }

      for (const file of files) {
        assert.ok(!/[—–]/.test(file.content), `${file.relativePath} must contain zero em-dash or en-dash`);
      }
    }
  });

  test('windsurf harness renders concise .windsurf/rules/playbook.md across tiers without duplicating rules', () => {
    const liteFiles = renderAdapters('ws-app', ['windsurf'], {
      tier: 'lite',
      commitLanguage: 'bilingual',
      stacks: ['react', 'mobile'],
    });
    assert.equal(liteFiles.length, 1);
    const wsLite = liteFiles[0];
    assert.equal(wsLite.relativePath, '.windsurf/rules/playbook.md');
    const fm = parseFrontmatterBlock(wsLite.content);
    assert.equal(fm.trigger, 'always_on');
    assert.match(fm.description, /lite tier/);
    assert.match(wsLite.content, /\[AGENTS\.md\]\(\.\.\/\.\.\/AGENTS\.md\)/);
    assert.match(wsLite.content, /\.agents\/stacks\/react\/STACK\.md/);
    assert.match(wsLite.content, /\.agents\/stacks\/mobile\/STACK\.md/);
    assert.match(wsLite.content, /npx -y @gripm\/playbook verify/);
    assert.match(wsLite.content, /commitLanguage: bilingual/);
    assert.ok(!wsLite.content.includes('Refinement Gate (R1)'), 'windsurf adapter must not duplicate governance bodies');
    assert.ok(!/[—–]/.test(wsLite.content));

    const strictFiles = renderAdapters('ws-ent', ['windsurf'], {
      tier: 'strict',
      commitLanguage: 'es',
      stacks: [],
    });
    const wsStrict = strictFiles[0].content;
    assert.match(wsStrict, /`strict`/);
    assert.match(wsStrict, /npx -y @gripm\/playbook gate <TASK-ID>/);
    assert.match(wsStrict, /npx -y @gripm\/playbook audit --strict/);
    assert.match(wsStrict, /100% in imperative English/);
    assert.ok(!/[—–]/.test(wsStrict));
  });

  test('CLI init supports all 7 harness modes (antigravity, claude, cursor, copilot, windsurf, opencode, and none)', () => {
    const allRepo = makeTempDir('pb-all-harnesses-');
    fs.writeFileSync(
      path.join(allRepo, 'package.json'),
      JSON.stringify({ name: 'all-harnesses-app', dependencies: { react: '^18.2.0' } }),
      'utf8',
    );

    const allRes = spawnSync(process.execPath, [
      INIT_CLI,
      '--repo', allRepo,
      '--source', REPO_ROOT,
      '--harnesses', 'all',
      '--roles',
      '--no-board',
      '--yes',
    ], { encoding: 'utf8' });
    assert.equal(allRes.status, 0, `Init --harnesses all failed: ${allRes.stderr || allRes.stdout}`);

    const expectedPaths = [
      'AGENTS.md',
      '.agents/TEAM_PLAYBOOK.md',
      'CLAUDE.md',
      '.claude/agents/principal-engineer.md',
      '.claude/agents/qa-auditor.md',
      '.claude/agents/product-designer.md',
      '.claude/agents/market-researcher.md',
      '.cursor/rules/gripm-framework.mdc',
      '.cursor/rules/git-workflow.mdc',
      '.github/copilot-instructions.md',
      '.windsurf/rules/playbook.md',
      'opencode.json',
    ];
    for (const rel of expectedPaths) {
      const full = path.join(allRepo, rel);
      assert.ok(fs.existsSync(full), `Missing expected adapter/core file: ${rel}`);
      const content = fs.readFileSync(full, 'utf8');
      assert.ok(!/[—–]/.test(content.replace(/`[^`]*`/g, '')), `${rel} contains em-dash or en-dash`);
    }

    const lock = readLock(allRepo);
    assert.deepEqual(lock.harnesses, ['antigravity', 'cursor', 'claude', 'copilot', 'windsurf', 'opencode']);

    // Verify windsurf-only mode works cleanly without leaking other adapters
    const wsRepo = makeTempDir('pb-windsurf-only-');
    fs.writeFileSync(path.join(wsRepo, 'package.json'), JSON.stringify({ name: 'ws-only-app' }), 'utf8');
    const wsRes = spawnSync(process.execPath, [
      INIT_CLI,
      '--repo', wsRepo,
      '--source', REPO_ROOT,
      '--harness', 'windsurf',
      '--no-board',
      '--yes',
    ], { encoding: 'utf8' });
    assert.equal(wsRes.status, 0, wsRes.stderr || wsRes.stdout);
    assert.ok(fs.existsSync(path.join(wsRepo, '.windsurf/rules/playbook.md')));
    assert.ok(!fs.existsSync(path.join(wsRepo, 'CLAUDE.md')));
    assert.ok(!fs.existsSync(path.join(wsRepo, '.claude')));
    assert.ok(!fs.existsSync(path.join(wsRepo, '.cursor')));
    assert.ok(!fs.existsSync(path.join(wsRepo, '.github/copilot-instructions.md')));
    assert.ok(!fs.existsSync(path.join(wsRepo, 'opencode.json')));
    assert.deepEqual(readLock(wsRepo).harnesses, ['windsurf']);

    // Verify explicit none mode produces zero adapter files
    const noneRepo = makeTempDir('pb-none-mode-');
    fs.writeFileSync(path.join(noneRepo, 'package.json'), JSON.stringify({ name: 'none-only-app' }), 'utf8');
    const noneRes = spawnSync(process.execPath, [
      INIT_CLI,
      '--repo', noneRepo,
      '--source', REPO_ROOT,
      '--harnesses', 'none',
      '--no-board',
      '--yes',
    ], { encoding: 'utf8' });
    assert.equal(noneRes.status, 0, noneRes.stderr || noneRes.stdout);
    assert.ok(!fs.existsSync(path.join(noneRepo, '.windsurf')));
    assert.ok(!fs.existsSync(path.join(noneRepo, '.claude')));
    assert.ok(!fs.existsSync(path.join(noneRepo, '.agents', 'agents')));
    assert.deepEqual(readLock(noneRepo).harnesses, []);

    for (const dir of [allRepo, wsRepo, noneRepo]) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe('Native Antigravity agents (Main Agent, Custom Subagents, and mechanical tool limits) (PLAY-095)', () => {
  const REQUIRED_FIELDS = [
    'name',
    'description',
    'mainAgent',
    'subagent',
    'model',
    'commandExecutionPolicy',
    'tools',
    'skills',
  ];

  test('renderAntigravityAgents and renderAdapters emit 6 role-scoped .agents/agents/*.md files across all tiers', () => {
    for (const tier of ['lite', 'standard', 'strict']) {
      const direct = renderAntigravityAgents({ tier, commitLanguage: 'es' });
      const viaAdapter = renderAdapters('agy-app', ['antigravity'], { tier, commitLanguage: 'es' });
      assert.deepEqual(viaAdapter, direct);

      const paths = direct.map((f) => f.relativePath).sort();
      assert.deepEqual(paths, [
        '.agents/agents/market-researcher.md',
        '.agents/agents/pm-orchestrator.md',
        '.agents/agents/principal-engineer.md',
        '.agents/agents/product-designer.md',
        '.agents/agents/qa-auditor.md',
        '.agents/agents/release-management.md',
      ]);

      const byName = Object.fromEntries(
        direct.map((f) => [path.basename(f.relativePath, '.md'), { content: f.content, fm: parseFrontmatterBlock(f.content) }]),
      );

      for (const [role, entry] of Object.entries(byName)) {
        for (const field of REQUIRED_FIELDS) {
          assert.ok(entry.fm[field] !== undefined && entry.fm[field] !== '', `${role} missing frontmatter field: ${field}`);
        }
        assert.equal(entry.fm.name, role);
        assert.ok(!/[—–]/.test(entry.content), `${role}.md must contain zero em-dash or en-dash`);
        assert.match(entry.content, new RegExp(`\\.agents/skills/${role}/SKILL\\.md`));
      }

      // Main Agent vs Subagent symmetry
      assert.equal(byName['pm-orchestrator'].fm.mainAgent, 'true');
      assert.equal(byName['pm-orchestrator'].fm.subagent, 'false');
      assert.equal(byName['pm-orchestrator'].fm.model, 'inherit');

      assert.equal(byName['principal-engineer'].fm.mainAgent, 'true');
      assert.equal(byName['principal-engineer'].fm.subagent, 'true');
      assert.equal(byName['principal-engineer'].fm.commandExecutionPolicy, 'sandbox');

      assert.equal(byName['qa-auditor'].fm.mainAgent, 'true');
      assert.equal(byName['qa-auditor'].fm.subagent, 'true');
      assert.equal(byName['qa-auditor'].fm.commandExecutionPolicy, 'sandbox');

      assert.equal(byName['product-designer'].fm.mainAgent, 'false');
      assert.equal(byName['product-designer'].fm.subagent, 'true');

      assert.equal(byName['market-researcher'].fm.mainAgent, 'false');
      assert.equal(byName['market-researcher'].fm.subagent, 'true');
      assert.equal(byName['market-researcher'].fm.model, 'flash');

      assert.equal(byName['release-management'].fm.mainAgent, 'true');
      assert.equal(byName['release-management'].fm.subagent, 'true');
      assert.equal(byName['release-management'].fm.commandExecutionPolicy, 'sandbox');

      // Mechanical least-privilege tool allowlists
      assert.match(byName['qa-auditor'].fm.tools, /\bread_file\b/);
      assert.match(byName['qa-auditor'].fm.tools, /\brun_command\b/);
      assert.ok(!/\b(edit_file|write_file)\b/.test(byName['qa-auditor'].fm.tools), 'qa-auditor must have zero source-editing tools');

      assert.match(byName['market-researcher'].fm.tools, /\bread_file\b/);
      assert.match(byName['market-researcher'].fm.tools, /\bsearch_web\b/);
      assert.ok(!/\b(edit_file|write_file|run_command)\b/.test(byName['market-researcher'].fm.tools), 'market-researcher must stay read/web-only');

      assert.ok(!/\b(edit_file|write_file|run_command)\b/.test(byName['product-designer'].fm.tools), 'product-designer must have no application source edits');

      assert.match(byName['principal-engineer'].fm.tools, /\bedit_file\b/);
      assert.match(byName['principal-engineer'].fm.tools, /\bwrite_file\b/);

      // Tier alignment
      if (tier === 'lite') {
        assert.match(byName['pm-orchestrator'].content, /Standalone Mode/);
        assert.match(byName['principal-engineer'].content, /Standalone Mode/);
        assert.match(byName['qa-auditor'].content, /playbook verify/);
      } else if (tier === 'standard') {
        assert.match(byName['principal-engineer'].content, /playbook gate start/);
        assert.match(byName['qa-auditor'].content, /playbook gate <TASK-ID>/);
      } else {
        assert.match(byName['principal-engineer'].content, /Gate R1/);
        assert.match(byName['qa-auditor'].content, /playbook gate <TASK-ID> --strict/);
      }
    }
  });

  test('CLI init installs .agents/agents/*.md for antigravity and sync preserves local edits via lockfile provenance', () => {
    const tmp = makeTempDir('pb-agy-agents-');
    fs.writeFileSync(path.join(tmp, 'package.json'), JSON.stringify({ name: 'agy-cli-app' }), 'utf8');

    const initRes = spawnSync(process.execPath, [
      INIT_CLI,
      '--repo', tmp,
      '--source', REPO_ROOT,
      '--harness', 'antigravity',
      '--roles',
      '--no-board',
      '--yes',
    ], { encoding: 'utf8' });
    assert.equal(initRes.status, 0, `Init failed: ${initRes.stderr || initRes.stdout}`);

    const agentRoles = [
      'pm-orchestrator',
      'principal-engineer',
      'qa-auditor',
      'product-designer',
      'market-researcher',
      'release-management',
    ];
    for (const role of agentRoles) {
      const rel = `.agents/agents/${role}.md`;
      assert.ok(fs.existsSync(path.join(tmp, rel)), `Missing ${rel}`);
    }

    const lockBefore = readLock(tmp);
    assert.deepEqual(lockBefore.harnesses, ['antigravity']);
    assert.ok(lockBefore.files['.agents/agents/qa-auditor.md'], 'lockfile must track .agents/agents/qa-auditor.md');

    // Customize qa-auditor locally and run sync: local edit must be preserved, not overwritten or orphaned
    const qaPath = path.join(tmp, '.agents/agents/qa-auditor.md');
    const customMarker = '\n<!-- local-qa-override -->\n';
    fs.writeFileSync(qaPath, `${fs.readFileSync(qaPath, 'utf8')}${customMarker}`, 'utf8');

    const syncRes = spawnSync(process.execPath, [
      SYNC_CLI,
      '--repo', tmp,
      '--source', REPO_ROOT,
      '--yes',
    ], { encoding: 'utf8' });
    assert.equal(syncRes.status, 1, 'sync must exit 1 when a customized agent file is protected');
    assert.ok(fs.readFileSync(qaPath, 'utf8').includes(customMarker), 'customized agent file must not be overwritten');

    const lockAfter = readLock(tmp);
    assert.ok(lockAfter.customizations.includes('.agents/agents/qa-auditor.md'));
    for (const role of agentRoles) {
      assert.ok(fs.existsSync(path.join(tmp, `.agents/agents/${role}.md`)), `sync must not orphan .agents/agents/${role}.md`);
    }

    fs.rmSync(tmp, { recursive: true, force: true });
  });

  test('TEAM_PLAYBOOK.md documents native Antigravity custom subagents, mainAgent CLI, and workspace isolation', () => {
    const teamPlaybook = fs.readFileSync(path.join(REPO_ROOT, '.agents', 'TEAM_PLAYBOOK.md'), 'utf8');
    assert.match(teamPlaybook, /\.agents\/agents\/\*\.md/);
    assert.match(teamPlaybook, /agy --agent pm-orchestrator/);
    assert.match(teamPlaybook, /Workspace: "share"` \/ `"branch"/);
  });

  test('standalone init --yes skips backlog/tasks and .gripm/config.json by default and avoids duplicate .agents/agents/ writes (PLAY-105)', () => {
    const tmp = makeTempDir('pb-lite-clean-init-');
    fs.writeFileSync(path.join(tmp, 'package.json'), JSON.stringify({ name: 'lite-clean-app' }), 'utf8');

    try {
      const res = spawnSync(process.execPath, [
        INIT_CLI,
        '--repo', tmp,
        '--source', REPO_ROOT,
        '--roles',
        '--yes',
      ], { encoding: 'utf8' });

      assert.equal(res.status, 0, `Init failed: ${res.stderr || res.stdout}`);
      assert.ok(!fs.existsSync(path.join(tmp, 'backlog', 'tasks')), 'standalone lite init --yes must not create backlog/tasks/');
      assert.ok(!fs.existsSync(path.join(tmp, '.gripm', 'config.json')), 'standalone lite init --yes must not create .gripm/config.json');

      const occurrences = (res.stdout.match(/\.agents\/agents\/qa-auditor\.md/g) || []).length;
      assert.equal(occurrences, 1, `expected .agents/agents/qa-auditor.md to be logged once, got ${occurrences}:\n${res.stdout}`);
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });
});

