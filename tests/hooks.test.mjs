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
    assert.ok(gitContent.includes('--base "$BASE_REF" --strict'));
    const mode = fs.statSync(gitHookPath).mode & 0o111;
    assert.ok(mode !== 0, 'git pre-push hook must remain executable');

    const settings = JSON.parse(fs.readFileSync(claudePath, 'utf8'));
    assert.equal(settings.theme, 'dark');
    assert.deepEqual(settings.permissions, { allow: ['Bash(npm test)'] });
    assert.equal(settings.hooks.PreToolUse.length, 1);
    assert.equal(settings.hooks.Stop.length, 2);
    assert.equal(settings.hooks.TaskCompleted.length, 1);
    assert.match(JSON.stringify(settings.hooks.Stop), /hooks run --event stop --strict/);
    assert.match(JSON.stringify(settings.hooks.TaskCompleted), /hooks run --event task-completed --strict/);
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

  test('N2 e2e: pre-push hook diffs against @{upstream} and blocks a committed @ts-ignore on clean tree', (t) => {
    const baseDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pb-hooks-e2e-push-'));
    t.after(() => fs.rmSync(baseDir, { recursive: true, force: true }));

    const bareRemote = path.join(baseDir, 'remote.git');
    const localRepo = path.join(baseDir, 'local');
    const binDir = path.join(baseDir, 'bin');
    fs.mkdirSync(bareRemote, { recursive: true });
    fs.mkdirSync(localRepo, { recursive: true });
    fs.mkdirSync(binDir, { recursive: true });

    // Local shim so `playbook` on PATH resolves to this repo's CLI without network
    const shimPath = path.join(binDir, 'playbook');
    fs.writeFileSync(shimPath, `#!/usr/bin/env sh\nexec "${process.execPath}" "${PLAYBOOK_CLI}" "$@"\n`, { mode: 0o755 });
    fs.chmodSync(shimPath, 0o755);

    const env = {
      ...process.env,
      PATH: `${binDir}${path.delimiter}${process.env.PATH || ''}`,
      GIT_AUTHOR_NAME: 'Test',
      GIT_AUTHOR_EMAIL: 'test@example.com',
      GIT_COMMITTER_NAME: 'Test',
      GIT_COMMITTER_EMAIL: 'test@example.com',
    };

    assert.equal(spawnSync('git', ['init', '--bare', '-q', bareRemote], { env }).status, 0);
    assert.equal(spawnSync('git', ['init', '-q', '-b', 'main'], { cwd: localRepo, env }).status, 0);
    assert.equal(spawnSync('git', ['remote', 'add', 'origin', bareRemote], { cwd: localRepo, env }).status, 0);

    fs.writeFileSync(
      path.join(localRepo, 'package.json'),
      JSON.stringify({ name: 'push-e2e', version: '1.0.0', scripts: { test: 'node --test tests/*.test.mjs' } }, null, 2),
    );
    fs.mkdirSync(path.join(localRepo, 'src'), { recursive: true });
    fs.mkdirSync(path.join(localRepo, 'tests'), { recursive: true });
    fs.writeFileSync(path.join(localRepo, 'src', 'app.ts'), 'export const value: number = 1;\n');
    fs.writeFileSync(
      path.join(localRepo, 'tests', 'app.test.mjs'),
      "import test from 'node:test';\nimport assert from 'node:assert/strict';\ntest('ok', () => assert.equal(1, 1));\n",
    );

    assert.equal(spawnSync('git', ['add', '.'], { cwd: localRepo, env }).status, 0);
    assert.equal(spawnSync('git', ['commit', '-q', '-m', 'chore: initial commit'], { cwd: localRepo, env }).status, 0);
    assert.equal(spawnSync('git', ['push', '-q', '-u', 'origin', 'main'], { cwd: localRepo, env }).status, 0);

    // Install pre-push hook (with --yes to verify CLI parity too)
    const inst = runPlaybook(['hooks', 'install', '--target', 'git', '--yes', '--repo', localRepo]);
    assert.equal(inst.status, 0, inst.stderr || inst.stdout);

    // Commit a suppression so working tree is CLEAN at push time
    fs.writeFileSync(path.join(localRepo, 'src', 'app.ts'), '// @ts-ignore\nexport const value: number = 2;\n');
    assert.equal(spawnSync('git', ['add', 'src/app.ts'], { cwd: localRepo, env }).status, 0);
    assert.equal(spawnSync('git', ['commit', '-q', '-m', 'feat: add suppression'], { cwd: localRepo, env }).status, 0);

    const blockedPush = spawnSync('git', ['push', 'origin', 'main'], { cwd: localRepo, env, encoding: 'utf8' });
    assert.notEqual(blockedPush.status, 0, 'pre-push must block committed @ts-ignore even with clean working tree');
    assert.match(blockedPush.stdout + blockedPush.stderr, /SLOP-002/);

    // Fix the suppression and verify push now succeeds
    fs.writeFileSync(path.join(localRepo, 'src', 'app.ts'), 'export const value: number = 2;\n');
    assert.equal(spawnSync('git', ['add', 'src/app.ts'], { cwd: localRepo, env }).status, 0);
    assert.equal(spawnSync('git', ['commit', '-q', '-m', 'fix: remove suppression'], { cwd: localRepo, env }).status, 0);

    const okPush = spawnSync('git', ['push', 'origin', 'main'], { cwd: localRepo, env, encoding: 'utf8' });
    assert.equal(okPush.status, 0, `expected push to succeed after fix:\n${okPush.stdout}\n${okPush.stderr}`);
  });

  test('N3 & N4: Claude Stop hook exits 2 with stderr on slop, respects stop_hook_active, and skips slow tests', (t) => {
    const tmp = makeTempRepo('pb-hooks-claude-run-', { git: false });
    t.after(() => fs.rmSync(tmp, { recursive: true, force: true }));

    const env = {
      ...process.env,
      GIT_AUTHOR_NAME: 'Test',
      GIT_AUTHOR_EMAIL: 'test@example.com',
      GIT_COMMITTER_NAME: 'Test',
      GIT_COMMITTER_EMAIL: 'test@example.com',
    };
    assert.equal(spawnSync('git', ['init', '-q'], { cwd: tmp, env }).status, 0);
    fs.writeFileSync(
      path.join(tmp, 'package.json'),
      JSON.stringify({ name: 'stop-hook-test', version: '1.0.0', scripts: { test: 'node -e "process.exit(99)"' } }),
    );
    fs.mkdirSync(path.join(tmp, 'src'), { recursive: true });
    fs.writeFileSync(path.join(tmp, 'src', 'ok.ts'), 'export const x = 1;\n');
    assert.equal(spawnSync('git', ['add', '.'], { cwd: tmp, env }).status, 0);
    assert.equal(spawnSync('git', ['commit', '-q', '-m', 'init'], { cwd: tmp, env }).status, 0);

    // Clean tree -> exits 0 silently without running npm test (which would exit 99)
    const cleanRes = spawnSync(process.execPath, [PLAYBOOK_CLI, 'hooks', 'run', '--event', 'stop', '--repo', tmp], {
      input: JSON.stringify({ stop_hook_active: false, cwd: tmp }),
      encoding: 'utf8',
    });
    assert.equal(cleanRes.status, 0, cleanRes.stderr);

    // Introduce @ts-ignore -> exits 2 (Claude blocking code) with diagnostic on stderr
    fs.writeFileSync(path.join(tmp, 'src', 'ok.ts'), '// @ts-ignore\nexport const x = 2;\n');
    const blockRes = spawnSync(process.execPath, [PLAYBOOK_CLI, 'hooks', 'run', '--event', 'stop', '--repo', tmp], {
      input: JSON.stringify({ stop_hook_active: false, cwd: tmp }),
      encoding: 'utf8',
    });
    assert.equal(blockRes.status, 2, 'Claude Stop hook must exit 2 to block');
    assert.match(blockRes.stderr, /SLOP-002/);

    // Loop guard: stop_hook_active: true -> exits 0 immediately to prevent infinite loops
    const guardRes = spawnSync(process.execPath, [PLAYBOOK_CLI, 'hooks', 'run', '--event', 'stop', '--repo', tmp], {
      input: JSON.stringify({ stop_hook_active: true, cwd: tmp }),
      encoding: 'utf8',
    });
    assert.equal(guardRes.status, 0, 'stop_hook_active: true must bail out with exit 0');
  });

  test('default auto target skips .claude/settings.json when Claude harness is not present and pins npx version', (t) => {
    const tmp = makeTempRepo('pb-hooks-auto-', { git: true });
    t.after(() => fs.rmSync(tmp, { recursive: true, force: true }));

    const res = runPlaybook(['hooks', 'install', '--yes', '--repo', tmp]);
    assert.equal(res.status, 0, res.stderr || res.stdout);
    assert.ok(fs.existsSync(path.join(tmp, '.git', 'hooks', 'pre-push')));
    assert.ok(!fs.existsSync(path.join(tmp, '.claude', 'settings.json')), 'must not create .claude/settings.json when Claude is not detected');

    const gitHook = fs.readFileSync(path.join(tmp, '.git', 'hooks', 'pre-push'), 'utf8');
    assert.match(gitHook, /npx -y @gripm\/playbook@\d+\.\d+\.\d+/, 'npx fallback must pin package version');

    // Once CLAUDE.md exists, auto target installs Claude hooks too
    fs.writeFileSync(path.join(tmp, 'CLAUDE.md'), '# Claude\n');
    const res2 = runPlaybook(['hooks', 'install', '--repo', tmp]);
    assert.equal(res2.status, 0, res2.stderr || res2.stdout);
    assert.ok(fs.existsSync(path.join(tmp, '.claude', 'settings.json')));
  });

  test('PLAY-127: hooks install warns when package.json lacks real test/typecheck/build scripts and stays silent when present', (t) => {
    const tmpEmpty = makeTempRepo('pb-hooks-warn-empty-', {
      git: true,
      pkg: { name: 'empty-pkg', version: '1.0.0', scripts: { test: 'echo "Error: no test specified" && exit 1' } },
    });
    t.after(() => fs.rmSync(tmpEmpty, { recursive: true, force: true }));

    const textRes = runPlaybook(['hooks', 'install', '--target', 'git', '--repo', tmpEmpty]);
    assert.equal(textRes.status, 0, textRes.stderr || textRes.stdout);
    assert.match(textRes.stdout, /UNVERIFIED/, 'text output must warn that pre-push will block as UNVERIFIED');
    assert.match(textRes.stdout, /--fast/, 'warning must mention --fast alternative');

    const jsonRes = runPlaybook(['hooks', 'install', '--target', 'git', '--json', '--repo', tmpEmpty]);
    assert.equal(jsonRes.status, 0, jsonRes.stderr || jsonRes.stdout);
    const parsed = JSON.parse(jsonRes.stdout);
    assert.equal(parsed.warnings.length, 1);
    assert.match(parsed.warnings[0], /UNVERIFIED/);

    const tmpWithTest = makeTempRepo('pb-hooks-warn-ok-', {
      git: true,
      pkg: { name: 'tested-pkg', version: '1.0.0', scripts: { test: 'node --test' } },
    });
    t.after(() => fs.rmSync(tmpWithTest, { recursive: true, force: true }));

    const okRes = runPlaybook(['hooks', 'install', '--target', 'git', '--json', '--repo', tmpWithTest]);
    assert.equal(okRes.status, 0, okRes.stderr || okRes.stdout);
    const okParsed = JSON.parse(okRes.stdout);
    assert.deepEqual(okParsed.warnings, []);
  });
});
