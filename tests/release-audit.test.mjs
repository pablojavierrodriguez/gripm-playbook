import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { auditRelease, extractReferencedTaskIds } from '../scripts/release-audit.mjs';
import { readReleaseConfig, resolveCanonicalNotesSource, validateReleaseNotesEditorial } from '../scripts/lib/release-config.mjs';

const __filename = fileURLToPath(import.meta.url);
const ROOT = path.resolve(path.dirname(__filename), '..');
const AUDIT_SCRIPT = path.join(ROOT, 'scripts', 'release-audit.mjs');
const PLAYBOOK_BIN = path.join(ROOT, 'scripts', 'sync-playbook.mjs');

function makeTempGitRepo(prefix = 'release-audit-test-') {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  const git = (...args) =>
    execFileSync('git', ['-C', dir, ...args], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
      env: {
        ...process.env,
        GIT_AUTHOR_NAME: 'Test Bot',
        GIT_AUTHOR_EMAIL: 'test@example.com',
        GIT_COMMITTER_NAME: 'Test Bot',
        GIT_COMMITTER_EMAIL: 'test@example.com',
      },
    });
  git('init', '-b', 'main');
  return { dir, git };
}

function writeTask(repoDir, id, frontmatter) {
  const tasksDir = path.join(repoDir, 'backlog', 'tasks');
  fs.mkdirSync(tasksDir, { recursive: true });
  const lines = ['---', `id: ${id}`, `title: "Task ${id}"`];
  for (const [k, v] of Object.entries(frontmatter)) {
    lines.push(`${k}: ${v}`);
  }
  lines.push('---', '', '## Description', 'Sample task.');
  fs.writeFileSync(path.join(tasksDir, `${id} - sample.md`), `${lines.join('\n')}\n`, 'utf8');
}

describe('release-config and release-audit (PLAY-108)', () => {
  test('extractReferencedTaskIds parses single IDs and range notation', () => {
    const ids = extractReferencedTaskIds(
      'feat(PLAY-101..104): harden suite\nfix(DEV-12): bugfix\nRefs: SPEC-005..SPEC-007'
    );
    assert.deepEqual(
      [...ids].sort(),
      ['DEV-12', 'PLAY-101', 'PLAY-102', 'PLAY-103', 'PLAY-104', 'SPEC-005', 'SPEC-006', 'SPEC-007']
    );
  });

  test('readReleaseConfig reads .gripm/config.json release hooks and falls back cleanly', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rel-cfg-'));
    try {
      const empty = readReleaseConfig(dir);
      assert.equal(empty.found, false);
      assert.equal(empty.baseBranch, 'main');
      assert.equal(empty.notesSource, null);

      fs.mkdirSync(path.join(dir, '.gripm'), { recursive: true });
      fs.writeFileSync(
        path.join(dir, '.gripm', 'config.json'),
        JSON.stringify({
          release: {
            notesSource: 'docs/releases/vX.Y.Z.md',
            syncCommand: 'npm run sync:notes',
            backlogSyncCommand: 'npm run backlog:sync',
            reconcileCommand: 'npm run release:reconcile',
            baseBranch: 'production',
          },
        }),
        'utf8'
      );

      const loaded = readReleaseConfig(dir);
      assert.equal(loaded.found, true);
      assert.equal(loaded.notesSource, 'docs/releases/vX.Y.Z.md');
      assert.equal(loaded.syncCommand, 'npm run sync:notes');
      assert.equal(loaded.backlogSyncCommand, 'npm run backlog:sync');
      assert.equal(loaded.reconcileCommand, 'npm run release:reconcile');
      assert.equal(loaded.baseBranch, 'production');
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  test('resolveCanonicalNotesSource resolves per-version template docs/releases/vX.Y.Z.md', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rel-perver-'));
    try {
      fs.mkdirSync(path.join(dir, '.gripm'), { recursive: true });
      fs.mkdirSync(path.join(dir, 'docs', 'releases'), { recursive: true });
      fs.writeFileSync(
        path.join(dir, '.gripm', 'config.json'),
        JSON.stringify({ release: { notesSource: 'docs/releases/vX.Y.Z.md' } }),
        'utf8'
      );
      fs.writeFileSync(path.join(dir, 'docs', 'releases', 'v1.0.0.md'), '# v1.0.0 - Launch\n\nHello.', 'utf8');
      fs.writeFileSync(path.join(dir, 'docs', 'releases', 'v1.2.0.md'), '# v1.2.0 - Faster Sync\n\nSpeedup.', 'utf8');

      const latest = resolveCanonicalNotesSource(dir);
      assert.equal(latest.kind, 'per-version');
      assert.ok(latest.path.endsWith(path.join('docs', 'releases', 'v1.2.0.md')));

      const exact = resolveCanonicalNotesSource(dir, { targetVersion: '1.0.0' });
      assert.ok(exact.path.endsWith(path.join('docs', 'releases', 'v1.0.0.md')));
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  test('validateReleaseNotesEditorial flags em-dash (REL-004), title IDs (REL-005), and body IDs (REL-006)', () => {
    const findings = validateReleaseNotesEditorial(
      'v1.0.0 \u2014 Fix DEV-123',
      'Improved sync \u2013 closes PLAY-009',
      { strict: false }
    );
    const codes = findings.map((f) => `${f.code}:${f.severity}`);
    assert.ok(codes.includes('REL-004:ERROR'));
    assert.ok(codes.includes('REL-005:ERROR'));
    assert.ok(codes.includes('REL-006:WARNING'));

    const strictFindings = validateReleaseNotesEditorial('v1.0.0 - Clean Title', 'Closes PLAY-009', { strict: true });
    assert.deepEqual(
      strictFindings.map((f) => `${f.code}:${f.severity}`),
      ['REL-006:ERROR']
    );
  });

  test('auditRelease passes cleanly on reconciled repo', () => {
    const { dir, git } = makeTempGitRepo();
    try {
      fs.writeFileSync(path.join(dir, 'package.json'), JSON.stringify({ name: 'demo', version: '1.1.0' }), 'utf8');
      fs.writeFileSync(
        path.join(dir, 'CHANGELOG.md'),
        '# Changelog\n\n## [1.1.0] - 2026-12-20 - Faster Sync\n\n- Improved startup speed.\n',
        'utf8'
      );
      writeTask(dir, 'TASK-001', { status: 'done', releasedAt: '"v1.1.0"' });
      git('add', '.');
      git('commit', '-m', 'feat(TASK-001): ship faster sync');
      git('tag', '-a', 'v1.1.0', '-m', 'v1.1.0 - Faster Sync');

      const report = auditRelease({ repoDir: dir });
      assert.equal(report.ok, true);
      assert.equal(report.summary.errors, 0);
      assert.equal(report.summary.warnings, 0);
      assert.equal(report.tag, 'v1.1.0');
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  test('auditRelease fails on REL-001 version mismatch, REL-002 missing releasedAt, and REL-003 shipped ready task', () => {
    const { dir, git } = makeTempGitRepo();
    try {
      fs.writeFileSync(path.join(dir, 'package.json'), JSON.stringify({ name: 'demo', version: '1.0.0' }), 'utf8');
      fs.writeFileSync(
        path.join(dir, 'CHANGELOG.md'),
        '# Changelog\n\n## [1.0.0] - 2026-12-20 - Launch\n\n- Initial release.\n',
        'utf8'
      );
      writeTask(dir, 'TASK-001', { status: 'ready' });
      writeTask(dir, 'TASK-002', { status: 'done' });
      git('add', '.');
      git('commit', '-m', 'feat(TASK-001): ship initial release');
      git('tag', '-a', 'v1.1.0', '-m', 'v1.1.0');

      const report = auditRelease({ repoDir: dir });
      assert.equal(report.ok, false);
      const codes = new Set(report.findings.map((f) => f.code));
      assert.ok(codes.has('REL-001'), 'expected REL-001 version parity error');
      assert.ok(codes.has('REL-002'), 'expected REL-002 missing releasedAt error');
      assert.ok(codes.has('REL-003'), 'expected REL-003 Production <= done drift error');
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  test('auditRelease treats deferred ready task predating tag as WARNING (no false positive in non-strict hotfix)', () => {
    const { dir, git } = makeTempGitRepo();
    try {
      fs.writeFileSync(path.join(dir, 'package.json'), JSON.stringify({ name: 'demo', version: '1.0.1' }), 'utf8');
      fs.writeFileSync(
        path.join(dir, 'CHANGELOG.md'),
        '# Changelog\n\n## [1.0.1] - 2026-12-20 - Security Patch\n\n- Patched auth header.\n',
        'utf8'
      );
      writeTask(dir, 'TASK-010', { status: 'done', releasedAt: '"v1.0.1"' });
      writeTask(dir, 'TASK-011', { status: 'ready', completedAt: '"2026-01-01"' });
      git('add', '.');
      git('commit', '-m', 'fix(TASK-010): patch auth header');
      git('tag', '-a', 'v1.0.1', '-m', 'v1.0.1');

      const normal = auditRelease({ repoDir: dir, strict: false });
      assert.equal(normal.ok, true);
      assert.equal(normal.summary.warnings, 1);
      assert.equal(normal.findings[0].code, 'REL-003');
      assert.equal(normal.findings[0].severity, 'WARNING');

      const strict = auditRelease({ repoDir: dir, strict: true });
      assert.equal(strict.ok, false);
      assert.equal(strict.findings[0].severity, 'ERROR');
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  test('CLI router dispatches "playbook release audit --json" and exits 0 on reconciled repo', () => {
    const { dir, git } = makeTempGitRepo();
    try {
      fs.writeFileSync(path.join(dir, 'package.json'), JSON.stringify({ name: 'router-demo', version: '1.0.0' }, null, 2), 'utf8');
      fs.writeFileSync(path.join(dir, 'CHANGELOG.md'), '# Changelog\n\n## [1.0.0] - 2026-12-20 - Clean Launch\n\n- Improved onboarding.\n', 'utf8');
      writeTask(dir, 'DEMO-001', { status: 'done', releasedAt: '"v1.0.0"' });
      git('add', '.');
      git('commit', '-m', 'feat(DEMO-001): initial release');
      git('tag', '-a', 'v1.0.0', '-m', 'v1.0.0');

      const proc = spawnSync(process.execPath, [PLAYBOOK_BIN, 'release', 'audit', '--repo', dir, '--json'], {
        cwd: ROOT,
        encoding: 'utf8',
      });
      assert.equal(proc.status, 0, `Expected exit 0, got ${proc.status}: ${proc.stderr}\n${proc.stdout}`);
      const parsed = JSON.parse(proc.stdout);
      assert.equal(parsed.ok, true);
      assert.equal(parsed.summary.errors, 0);
      assert.equal(parsed.tag, 'v1.0.0');
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  test('direct release-audit CLI exits 0 on --help', () => {
    const proc = spawnSync(process.execPath, [AUDIT_SCRIPT, '--help'], { encoding: 'utf8' });
    assert.equal(proc.status, 0);
    assert.ok(proc.stdout.includes('REL-001'));
  });
});
