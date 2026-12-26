import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PLAYBOOK_CLI = path.join(REPO_ROOT, 'scripts', 'sync-playbook.mjs');

function makeTempRepo(prefix) {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

function runPlaybook(args) {
  return spawnSync(process.execPath, [PLAYBOOK_CLI, ...args], { encoding: 'utf8' });
}

describe('PLAY-122: playbook audit-harness cross-harness auditor', () => {
  test('clean repo exits 0 under --strict and emits valid JSON', (t) => {
    const tmp = makeTempRepo('pb-harness-clean-');
    t.after(() => fs.rmSync(tmp, { recursive: true, force: true }));

    fs.writeFileSync(path.join(tmp, 'package.json'), JSON.stringify({ name: 'clean', scripts: { test: 'echo ok' } }), 'utf8');
    fs.writeFileSync(path.join(tmp, 'AGENTS.md'), '# Clean Repo\n\nRun `npm test` before shipping.\n', 'utf8');

    const res = runPlaybook(['audit-harness', '--repo', tmp, '--strict', '--json']);
    assert.equal(res.status, 0, res.stderr || res.stdout);
    const report = JSON.parse(res.stdout);
    assert.equal(report.passed, true);
    assert.equal(report.summary.errors, 0);
    assert.equal(report.summary.warnings, 0);
    assert.equal(report.summary.instructionFiles, 1);
  });

  test('HARNESS-001 flags instruction bloat (warn > 150, error > 300 or --max-lines)', (t) => {
    const tmp = makeTempRepo('pb-harness-001-');
    t.after(() => fs.rmSync(tmp, { recursive: true, force: true }));

    fs.writeFileSync(path.join(tmp, 'AGENTS.md'), Array.from({ length: 170 }, (_, i) => `Line ${i + 1}`).join('\n'), 'utf8');
    const warnRes = runPlaybook(['audit-harness', '--repo', tmp, '--json']);
    assert.equal(warnRes.status, 0);
    const warnReport = JSON.parse(warnRes.stdout);
    assert.equal(warnReport.findings.some((f) => f.code === 'HARNESS-001' && f.severity === 'warning'), true);

    const strictCustom = runPlaybook(['audit-harness', '--repo', tmp, '--max-lines', '100', '--strict', '--json']);
    assert.equal(strictCustom.status, 1);
    const errReport = JSON.parse(strictCustom.stdout);
    assert.equal(errReport.findings.some((f) => f.code === 'HARNESS-001' && f.severity === 'error'), true);
  });

  test('HARNESS-002 flags all-caps boosters outside code fences and ignores fenced code blocks', (t) => {
    const tmp = makeTempRepo('pb-harness-002-');
    t.after(() => fs.rmSync(tmp, { recursive: true, force: true }));

    // Inside code fence only -> must NOT trigger HARNESS-002
    const fencedOnly = [
      '# Instructions',
      '```txt',
      'NEVER MUST CRITICAL PROHIBITED ALWAYS NUNCA PROHIBIDO OBLIGATORIO',
      'NEVER MUST CRITICAL PROHIBITED ALWAYS NUNCA PROHIBIDO OBLIGATORIO',
      '```',
    ].join('\n');
    fs.writeFileSync(path.join(tmp, 'AGENTS.md'), fencedOnly, 'utf8');
    const cleanFence = JSON.parse(runPlaybook(['audit-harness', '--repo', tmp, '--json']).stdout);
    assert.equal(cleanFence.findings.some((f) => f.code === 'HARNESS-002'), false);

    // Outside code fence (>= 15) -> error
    const shouting = Array.from({ length: 16 }, () => 'You MUST NEVER do this.').join('\n');
    fs.writeFileSync(path.join(tmp, 'AGENTS.md'), shouting, 'utf8');
    const shoutRes = runPlaybook(['audit-harness', '--repo', tmp, '--strict', '--json']);
    assert.equal(shoutRes.status, 1);
    const shoutReport = JSON.parse(shoutRes.stdout);
    assert.equal(shoutReport.findings.some((f) => f.code === 'HARNESS-002' && f.severity === 'error'), true);
  });

  test('HARNESS-003 flags broken repo paths and missing npm scripts, ignoring code fences', (t) => {
    const tmp = makeTempRepo('pb-harness-003-');
    t.after(() => fs.rmSync(tmp, { recursive: true, force: true }));

    fs.writeFileSync(path.join(tmp, 'package.json'), JSON.stringify({ name: 'app', scripts: { test: 'echo ok' } }), 'utf8');
    const content = [
      '# Guide',
      'Run `npm run nonexistent:script` and inspect `scripts/missing-file.mjs`.',
      '```bash',
      'Run `npm run fenced:ignored` and `scripts/also-ignored.mjs`',
      '```',
    ].join('\n');
    fs.writeFileSync(path.join(tmp, 'AGENTS.md'), content, 'utf8');

    const res = runPlaybook(['audit-harness', '--repo', tmp, '--strict', '--json']);
    assert.equal(res.status, 1);
    const report = JSON.parse(res.stdout);
    const h3 = report.findings.filter((f) => f.code === 'HARNESS-003');
    assert.equal(h3.length, 2, `Expected 2 HARNESS-003 findings, got ${h3.length}`);
    assert.ok(h3.some((f) => f.message.includes('nonexistent:script')));
    assert.ok(h3.some((f) => f.message.includes('scripts/missing-file.mjs')));
  });

  test('HARNESS-004 flags MCP config bloat (> 5 servers) and HARNESS-005 flags duplicate full instruction files', (t) => {
    const tmp = makeTempRepo('pb-harness-004-005-');
    t.after(() => fs.rmSync(tmp, { recursive: true, force: true }));

    const mcpServers = Object.fromEntries(Array.from({ length: 6 }, (_, i) => [`srv${i + 1}`, { command: 'node' }]));
    fs.writeFileSync(path.join(tmp, '.mcp.json'), JSON.stringify({ mcpServers }, null, 2), 'utf8');

    const longBody = Array.from({ length: 85 }, (_, i) => `Rule ${i + 1}`).join('\n');
    fs.writeFileSync(path.join(tmp, 'AGENTS.md'), longBody, 'utf8');
    fs.writeFileSync(path.join(tmp, 'CLAUDE.md'), longBody, 'utf8');

    const report = JSON.parse(runPlaybook(['audit-harness', '--repo', tmp, '--json']).stdout);
    assert.equal(report.findings.some((f) => f.code === 'HARNESS-004' && f.severity === 'warning'), true);
    assert.equal(report.findings.some((f) => f.code === 'HARNESS-005' && f.severity === 'warning'), true);
  });

  test('playbook explain HARNESS-001..HARNESS-005 works offline', () => {
    for (const code of ['HARNESS-001', 'HARNESS-002', 'HARNESS-003', 'HARNESS-004', 'HARNESS-005']) {
      const res = runPlaybook(['explain', code]);
      assert.equal(res.status, 0, `explain ${code} failed: ${res.stderr}`);
      assert.ok(res.stdout.includes(code));
      assert.ok(res.stdout.includes('Remediation:'));
    }
  });
});
