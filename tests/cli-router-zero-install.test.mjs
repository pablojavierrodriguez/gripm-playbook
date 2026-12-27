import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { isDirectEntrypoint } from '../scripts/lib/cli-router.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PKG = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
const MAIN_BIN = path.resolve(ROOT, PKG.bin.playbook);

function createTempRepo(prefix = 'zero-install-') {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

function writeRepoFile(dir, relPath, content) {
  const fullPath = path.join(dir, relPath);
  fs.mkdirSync(path.dirname(fullPath), { recursive: true });
  fs.writeFileSync(fullPath, content, 'utf8');
  return fullPath;
}

function runPlaybook(args, cwd) {
  const result = spawnSync(process.execPath, [MAIN_BIN, ...args], {
    cwd,
    encoding: 'utf8',
    env: { ...process.env, NO_COLOR: '1' },
  });
  return {
    status: result.status,
    stdout: result.stdout || '',
    stderr: result.stderr || '',
    output: `${result.stdout || ''}${result.stderr || ''}`,
  };
}

describe('zero-install CLI execution via main playbook bin (PLAY-082)', () => {
  test('package.json bin.playbook and bin.gripm-playbook point to scripts/sync-playbook.mjs', () => {
    assert.equal(PKG.bin.playbook, 'scripts/sync-playbook.mjs');
    assert.equal(PKG.bin['gripm-playbook'], 'scripts/sync-playbook.mjs');
    assert.ok(fs.existsSync(MAIN_BIN));
  });

  test('help lists zero-install npx -y @gripm/playbook commands including audit-repo', () => {
    const repo = createTempRepo('zi-help-');
    try {
      const res = runPlaybook(['--help'], repo);
      assert.equal(res.status, 0, res.output);
      assert.match(res.output, /npx -y @gripm\/playbook/);
      for (const cmd of ['audit', 'audit-repo', 'check-loc', 'verify', 'gate', 'review']) {
        assert.ok(res.output.includes(cmd), `help output missing command "${cmd}"`);
      }
    } finally {
      fs.rmSync(repo, { recursive: true, force: true });
    }
  });

  test('audit and audit-ux scan an external repo without package.json or prior init (human and json)', () => {
    const repo = createTempRepo('zi-audit-nopkg-');
    try {
      writeRepoFile(repo, 'app/Form.tsx', 'export const Form = () => <input type="number" />;\n');

      const human = runPlaybook(['audit'], repo);
      assert.equal(human.status, 1, `UX-001 error should fail audit:\n${human.output}`);
      assert.match(human.output, /UX-001/);
      assert.match(human.output, /app\/Form\.tsx:1/);

      const json = runPlaybook(['audit-ux', '--format', 'json'], repo);
      assert.equal(json.status, 1, json.output);
      const parsed = JSON.parse(json.stdout);
      assert.equal(parsed.src, 'app');
      assert.equal(parsed.summary.ERROR, 1);
      assert.equal(parsed.findings[0].rule, 'UX-001');

      const jsonAlias = runPlaybook(['audit', '--json'], repo);
      assert.equal(jsonAlias.status, 1, jsonAlias.output);
      assert.equal(JSON.parse(jsonAlias.stdout).findings[0].rule, 'UX-001');
    } finally {
      fs.rmSync(repo, { recursive: true, force: true });
    }
  });

  test('audit-repo scans only the external repo in human and JSON modes', () => {
    const repo = createTempRepo('zi-audit-repo-');
    try {
      writeRepoFile(repo, 'src/index.ts', 'export const ok = 1;\n');

      const human = runPlaybook(['audit-repo'], repo);
      assert.equal(human.status, 0, human.output);
      assert.match(human.output, /1 files/);

      const json = runPlaybook(['audit-repo', '--format', 'json'], repo);
      assert.equal(json.status, 0, json.output);
      const parsed = JSON.parse(json.stdout);
      assert.equal(parsed.summary.totalFilesScanned, 1);
      assert.equal(parsed.score, 85); // 100 - 15 (no tests)

      const jsonFlag = runPlaybook(['audit-repo', '--json'], repo);
      assert.equal(jsonFlag.status, 0, jsonFlag.output);
      assert.equal(JSON.parse(jsonFlag.stdout).summary.totalFilesScanned, 1);
    } finally {
      fs.rmSync(repo, { recursive: true, force: true });
    }
  });

  test('check-loc scans only the external repo in human, --json, and --format json modes', () => {
    const repo = createTempRepo('zi-check-loc-');
    try {
      writeRepoFile(repo, 'src/a.js', 'export const a = 1;\n');
      writeRepoFile(repo, 'src/b.js', 'export const b = 2;\n');

      const human = runPlaybook(['check-loc'], repo);
      assert.equal(human.status, 0, human.output);
      assert.match(human.output, /Scanned:\s+2 source files/);
      assert.ok(human.output.includes(path.resolve(repo)), 'must display external repo root');

      const json = runPlaybook(['check-loc', '--json'], repo);
      assert.equal(json.status, 0, json.output);
      const parsed = JSON.parse(json.stdout);
      assert.equal(parsed.root, path.resolve(repo));
      assert.equal(parsed.scanned, 2);
      assert.equal(parsed.passed, true);

      const formatJson = runPlaybook(['check-loc', '--format', 'json'], repo);
      assert.equal(formatJson.status, 0, formatJson.output);
      assert.equal(JSON.parse(formatJson.stdout).scanned, 2);
    } finally {
      fs.rmSync(repo, { recursive: true, force: true });
    }
  });

  test('verify and gate --diff run against an uninitialized external repo without package.json or backlog/tasks/', () => {
    const repo = createTempRepo('zi-verify-');
    try {
      writeRepoFile(repo, 'src/App.tsx', 'export const App = () => <main>Hello</main>;\n');

      const verifyRes = runPlaybook(['verify'], repo);
      assert.equal(verifyRes.status, 1, `verify without code scripts must exit 1:\n${verifyRes.output}`);
      assert.ok(verifyRes.output.includes(path.resolve(repo)), 'verify must target external repo');
      assert.match(verifyRes.output, /VERIFY UNVERIFIED/);

      const allowRes = runPlaybook(['verify', '--allow-unverified'], repo);
      assert.equal(allowRes.status, 0, `verify --allow-unverified failed:\n${allowRes.output}`);
      assert.match(allowRes.output, /VERIFY UNVERIFIED/);

      const diffRes = runPlaybook(['gate', '--diff', '--allow-unverified'], repo);
      assert.equal(diffRes.status, 0, `gate --diff --allow-unverified failed:\n${diffRes.output}`);
      assert.match(diffRes.output, /VERIFY UNVERIFIED/);

      // Ensure gate <ID> in an external repo never leaks @gripm/playbook's own tasks
      const missingTask = runPlaybook(['gate', 'PLAY-001'], repo);
      assert.equal(missingTask.status, 1, missingTask.output);
      assert.match(missingTask.output, /no task found for "PLAY-001"/);
    } finally {
      fs.rmSync(repo, { recursive: true, force: true });
    }
  });

  test('review exits cleanly with clear message when no backlog/tasks/ exists and supports --json and --diff', () => {
    const repo = createTempRepo('zi-review-');
    try {
      writeRepoFile(repo, 'src/App.tsx', 'export const App = () => <main>Ok</main>;\n');

      const human = runPlaybook(['review'], repo);
      assert.equal(human.status, 0, human.output);
      assert.match(human.output, /No backlog\/tasks directory; nothing to gate/);

      const json = runPlaybook(['review', '--json'], repo);
      assert.equal(json.status, 0, json.output);
      const parsed = JSON.parse(json.stdout);
      assert.equal(parsed.root, path.resolve(repo));
      assert.equal(parsed.tasksDirExists, false);
      assert.equal(parsed.passed, true);

      const reviewDiff = runPlaybook(['review', '--diff', '--allow-unverified'], repo);
      assert.equal(reviewDiff.status, 0, reviewDiff.output);
      assert.match(reviewDiff.output, /VERIFY UNVERIFIED/);
    } finally {
      fs.rmSync(repo, { recursive: true, force: true });
    }
  });

  test('isDirectEntrypoint resolves symlinked bin shims cleanly', () => {
    const dir = createTempRepo('zi-symlink-');
    const linkPath = path.join(dir, 'playbook-shim.mjs');
    let symlinkCreated = false;
    try {
      fs.symlinkSync(MAIN_BIN, linkPath);
      symlinkCreated = true;
    } catch {
      // Windows without Developer Mode / admin privileges may reject file symlinks.
    }

    try {
      assert.equal(isDirectEntrypoint(MAIN_BIN, MAIN_BIN), true);
      assert.equal(isDirectEntrypoint(path.join(dir, 'other.mjs'), MAIN_BIN), false);
      if (symlinkCreated) {
        assert.equal(isDirectEntrypoint(linkPath, MAIN_BIN), true);
        const res = spawnSync(process.execPath, [linkPath, 'check-loc', '--json'], {
          cwd: dir,
          encoding: 'utf8',
        });
        assert.equal(res.status, 0, res.stderr || res.stdout);
        assert.equal(JSON.parse(res.stdout).root, path.resolve(dir));
      }
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  test('core SKILL.md docs specify zero-install npx -y @gripm/playbook commands without em/en-dashes', () => {
    const targets = [
      '.agents/skills/code-level-ux-auditor/SKILL.md',
      '.agents/skills/principal-engineer/SKILL.md',
      '.agents/skills/qa-auditor/SKILL.md',
    ];
    for (const rel of targets) {
      const content = fs.readFileSync(path.join(ROOT, rel), 'utf8');
      assert.match(content, /npx -y @gripm\/playbook/, `${rel} must document npx -y @gripm/playbook`);
      assert.ok(!/[—–]/.test(content.replace(/`[^`]*`/g, '')), `${rel} must not contain em/en-dashes`);
    }
    assert.match(
      fs.readFileSync(path.join(ROOT, '.agents/skills/code-level-ux-auditor/SKILL.md'), 'utf8'),
      /npx -y @gripm\/playbook audit/,
    );
    assert.match(
      fs.readFileSync(path.join(ROOT, '.agents/skills/principal-engineer/SKILL.md'), 'utf8'),
      /npx -y @gripm\/playbook audit-repo/,
    );
    assert.match(
      fs.readFileSync(path.join(ROOT, '.agents/skills/qa-auditor/SKILL.md'), 'utf8'),
      /npx -y @gripm\/playbook check-loc/,
    );
  });

  test('agents, skills, workflows, and commands contain zero bare "npx playbook " invocations (PLAY-103)', () => {
    const dirs = [
      { dir: 'agents', mode: 'md' },
      { dir: 'skills', mode: 'skill' },
      { dir: '.agents/skills', mode: 'skill' },
      { dir: '.agents/workflows', mode: 'md' },
      { dir: '.claude/commands', mode: 'md' },
    ];
    for (const { dir, mode } of dirs) {
      const abs = path.join(ROOT, dir);
      for (const entry of fs.readdirSync(abs, { withFileTypes: true })) {
        const filePath = mode === 'md'
          ? (entry.isFile() && entry.name.endsWith('.md') ? path.join(abs, entry.name) : null)
          : (entry.isDirectory() ? path.join(abs, entry.name, 'SKILL.md') : null);
        if (!filePath || !fs.existsSync(filePath)) continue;
        const rel = path.relative(ROOT, filePath).replace(/\\/g, '/');
        const content = fs.readFileSync(filePath, 'utf8');
        assert.doesNotMatch(content, /\bnpx\s+playbook\s+/, `${rel} must use npx -y @gripm/playbook`);
      }
    }
  });
});
