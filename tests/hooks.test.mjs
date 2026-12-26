import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { GIT_BEGIN_MARKER, GIT_END_MARKER } from '../scripts/lib/hooks-manager.mjs';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PLAYBOOK_CLI = path.join(REPO_ROOT, 'scripts', 'sync-playbook.mjs');

function makeTempRepo(prefix, { git = true, husky = false, pkg = null } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  if (git) fs.mkdirSync(path.join(dir, '.git', 'hooks'), { recursive: true });
  if (husky) fs.mkdirSync(path.join(dir, '.husky'), { recursive: true });
  if (pkg) fs.writeFileSync(path.join(dir, 'package.json'), JSON.stringify(pkg, null, 2), 'utf8');
  return dir;
}

function runPlaybook(args) {
  return spawnSync(process.execPath, [PLAYBOOK_CLI, ...args], { encoding: 'utf8' });
}

describe('PLAY-121: playbook hooks install|status|uninstall', () => {
  test('install --target all installs Git and Claude hooks non-destructively while preserving user content', (t) => {
    const tmp = makeTempRepo('pb-hooks-all-', { git: true });
    t.after(() => fs.rmSync(tmp, { recursive: true, force: true }));

    const gitHookPath = path.join(tmp, '.git', 'hooks', 'pre-push');
    fs.writeFileSync(gitHookPath, '#!/usr/bin/env sh\necho "user-pre-push"\n', { mode: 0o755 });

    const claudeDir = path.join(tmp, '.claude');
    fs.mkdirSync(claudeDir, { recursive: true });
    const claudePath = path.join(claudeDir, 'settings.json');
    fs.writeFileSync(
      claudePath,
      JSON.stringify({
        theme: 'dark',
        permissions: { allow: ['Bash(npm test)'] },
        hooks: {
          Stop: [{ hooks: [{ type: 'command', command: 'echo user-stop' }] }],
          PreToolUse: [{ matcher: 'Bash', hooks: [{ type: 'command', command: 'echo user-pre' }] }],
        },
      }, null, 2),
      'utf8',
    );

    const res = runPlaybook(['hooks', 'install', '--target', 'all', '--strict', '--repo', tmp]);
    assert.equal(res.status, 0, res.stderr || res.stdout);

    const gitContent = fs.readFileSync(gitHookPath, 'utf8');
    assert.ok(gitContent.includes('echo "user-pre-push"'), 'must preserve existing user git hook');
    assert.ok(gitContent.includes(GIT_BEGIN_MARKER));
    assert.ok(gitContent.includes(GIT_END_MARKER));
    assert.ok(gitContent.includes('verify --strict'));
    const mode = fs.statSync(gitHookPath).mode & 0o111;
    assert.ok(mode !== 0, 'git pre-push hook must remain executable');

    const settings = JSON.parse(fs.readFileSync(claudePath, 'utf8'));
    assert.equal(settings.theme, 'dark');
    assert.deepEqual(settings.permissions, { allow: ['Bash(npm test)'] });
    assert.equal(settings.hooks.PreToolUse.length, 1);
    assert.equal(settings.hooks.Stop.length, 2);
    assert.equal(settings.hooks.TaskCompleted.length, 1);
    assert.match(JSON.stringify(settings.hooks.Stop), /verify --strict/);
  });

  test('install is idempotent and prefers .husky/pre-push when .husky/ exists', (t) => {
    const tmp = makeTempRepo('pb-hooks-husky-', { git: true, husky: true });
    t.after(() => fs.rmSync(tmp, { recursive: true, force: true }));

    const r1 = runPlaybook(['hooks', 'install', '--target', 'all', '--repo', tmp]);
    assert.equal(r1.status, 0, r1.stderr || r1.stdout);
    const r2 = runPlaybook(['hooks', 'install', '--target', 'all', '--repo', tmp]);
    assert.equal(r2.status, 0, r2.stderr || r2.stdout);

    const huskyHook = path.join(tmp, '.husky', 'pre-push');
    assert.ok(fs.existsSync(huskyHook), 'must target .husky/pre-push when .husky exists');
    assert.ok(!fs.existsSync(path.join(tmp, '.git', 'hooks', 'pre-push')));

    const huskyText = fs.readFileSync(huskyHook, 'utf8');
    assert.equal(huskyText.split(GIT_BEGIN_MARKER).length - 1, 1, 'no duplicate git hook blocks');

    const settings = JSON.parse(fs.readFileSync(path.join(tmp, '.claude', 'settings.json'), 'utf8'));
    assert.equal(settings.hooks.Stop.length, 1, 'no duplicate Stop entries');
    assert.equal(settings.hooks.TaskCompleted.length, 1, 'no duplicate TaskCompleted entries');
  });

  test('--dry-run previews without writing and status --json reports accurate state', (t) => {
    const tmp = makeTempRepo('pb-hooks-dry-', { git: true });
    t.after(() => fs.rmSync(tmp, { recursive: true, force: true }));

    const dry = runPlaybook(['hooks', 'install', '--target', 'all', '--dry-run', '--repo', tmp]);
    assert.equal(dry.status, 0, dry.stderr || dry.stdout);
    assert.ok(!fs.existsSync(path.join(tmp, '.git', 'hooks', 'pre-push')), 'dry-run must not write git hook');
    assert.ok(!fs.existsSync(path.join(tmp, '.claude', 'settings.json')), 'dry-run must not write claude settings');

    const stBefore = runPlaybook(['hooks', 'status', '--json', '--repo', tmp]);
    assert.equal(stBefore.status, 0);
    const before = JSON.parse(stBefore.stdout);
    assert.equal(before.git.installed, false);
    assert.equal(before.claude.installed, false);

    runPlaybook(['hooks', 'install', '--target', 'git', '--repo', tmp]);
    const stMid = JSON.parse(runPlaybook(['hooks', 'status', '--json', '--repo', tmp]).stdout);
    assert.equal(stMid.git.installed, true);
    assert.equal(stMid.claude.installed, false);

    runPlaybook(['hooks', 'install', '--target', 'claude', '--repo', tmp]);
    const stAfter = JSON.parse(runPlaybook(['hooks', 'status', '--json', '--repo', tmp]).stdout);
    assert.equal(stAfter.git.installed, true);
    assert.equal(stAfter.claude.installed, true);
    assert.deepEqual(stAfter.claude.events, ['Stop', 'TaskCompleted']);
  });

  test('uninstall removes only managed blocks/entries and preserves user hooks and settings', (t) => {
    const tmp = makeTempRepo('pb-hooks-uninst-', { git: true });
    t.after(() => fs.rmSync(tmp, { recursive: true, force: true }));

    const gitHookPath = path.join(tmp, '.git', 'hooks', 'pre-push');
    fs.writeFileSync(gitHookPath, '#!/usr/bin/env sh\necho "keep-me"\n', { mode: 0o755 });
    fs.mkdirSync(path.join(tmp, '.claude'), { recursive: true });
    const claudePath = path.join(tmp, '.claude', 'settings.json');
    fs.writeFileSync(
      claudePath,
      JSON.stringify({
        customFlag: true,
        hooks: {
          Stop: [{ hooks: [{ type: 'command', command: 'echo keep-stop' }] }],
        },
      }, null, 2),
      'utf8',
    );

    assert.equal(runPlaybook(['hooks', 'install', '--target', 'all', '--repo', tmp]).status, 0);
    const uninst = runPlaybook(['hooks', 'uninstall', '--target', 'all', '--repo', tmp]);
    assert.equal(uninst.status, 0, uninst.stderr || uninst.stdout);

    const gitAfter = fs.readFileSync(gitHookPath, 'utf8');
    assert.ok(gitAfter.includes('echo "keep-me"'));
    assert.ok(!gitAfter.includes(GIT_BEGIN_MARKER));

    const claudeAfter = JSON.parse(fs.readFileSync(claudePath, 'utf8'));
    assert.equal(claudeAfter.customFlag, true);
    assert.equal(claudeAfter.hooks.Stop.length, 1);
    assert.equal(claudeAfter.hooks.Stop[0].hooks[0].command, 'echo keep-stop');
    assert.equal(claudeAfter.hooks.TaskCompleted, undefined);
  });
});
