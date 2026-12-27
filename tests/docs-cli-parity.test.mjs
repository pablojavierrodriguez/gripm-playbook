import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { PUBLIC_CLI_COMMANDS } from '../scripts/lib/cli-router.mjs';
import { auditHarness } from '../scripts/lib/harness-auditor.mjs';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const INIT_CLI = path.join(REPO_ROOT, 'scripts', 'init.mjs');
const PLAYBOOK_CLI = path.join(REPO_ROOT, 'scripts', 'sync-playbook.mjs');

describe('PLAY-123: Unhobbled AGENTS.md and CLI-to-docs parity', () => {
  test('default AGENTS.md from playbook init --yes is <= 45 lines, 0 boosters, and passes audit-harness --strict', (t) => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'pb-unhobble-init-'));
    t.after(() => fs.rmSync(tmp, { recursive: true, force: true }));

    fs.writeFileSync(
      path.join(tmp, 'package.json'),
      JSON.stringify({ name: 'unhobble-app', dependencies: { react: '^19.0.0' } }, null, 2),
      'utf8',
    );

    const initRes = spawnSync(process.execPath, [INIT_CLI, '--repo', tmp, '--source', REPO_ROOT, '--yes'], { encoding: 'utf8' });
    assert.equal(initRes.status, 0, initRes.stderr || initRes.stdout);

    const agents = fs.readFileSync(path.join(tmp, 'AGENTS.md'), 'utf8').replace(/\r\n/g, '\n');
    const lineCount = agents.trimEnd().split('\n').length;
    assert.ok(lineCount <= 45, `Expected default AGENTS.md <= 45 lines, got ${lineCount}`);
    assert.ok(!/[—–]/.test(agents), 'default AGENTS.md must contain zero em-dash or en-dash');

    const report = auditHarness(tmp);
    assert.equal(report.summary.errors, 0, JSON.stringify(report.findings));
    assert.equal(report.summary.warnings, 0, JSON.stringify(report.findings));
    assert.equal(report.files[0].boosters, 0, 'default AGENTS.md must contain zero all-caps boosters');

    const cliAudit = spawnSync(process.execPath, [PLAYBOOK_CLI, 'audit-harness', '--repo', tmp, '--strict'], { encoding: 'utf8' });
    assert.equal(cliAudit.status, 0, cliAudit.stderr || cliAudit.stdout);
  });

  test('repository AGENTS.md passes audit-harness --strict with 0 errors and 0 HARNESS-001/HARNESS-002 findings', () => {
    const report = auditHarness(REPO_ROOT);
    assert.equal(report.summary.errors, 0, JSON.stringify(report.findings));
    assert.equal(
      report.findings.filter((f) => f.code === 'HARNESS-001' || f.code === 'HARNESS-002').length,
      0,
      JSON.stringify(report.findings),
    );
  });

  test('README.md CLI commands have 100% parity with PUBLIC_CLI_COMMANDS and zero em-dashes', () => {
    const readme = fs.readFileSync(path.join(REPO_ROOT, 'README.md'), 'utf8');
    const llms = fs.readFileSync(path.join(REPO_ROOT, 'llms.txt'), 'utf8');
    const agents = fs.readFileSync(path.join(REPO_ROOT, 'AGENTS.md'), 'utf8');

    assert.ok(!/[—–]/.test(readme), 'README.md must not contain em-dash or en-dash');
    assert.ok(!/[—–]/.test(llms), 'llms.txt must not contain em-dash or en-dash');
    assert.ok(!/[—–]/.test(agents), 'AGENTS.md must not contain em-dash or en-dash');

    const documented = new Set();
    for (const match of readme.matchAll(/npx\s+(?:-y\s+)?@gripm\/playbook\s+([a-z][a-z0-9-]*)/g)) {
      documented.add(match[1]);
    }

    const publicSet = new Set(PUBLIC_CLI_COMMANDS);
    for (const cmd of documented) {
      assert.ok(publicSet.has(cmd), `README.md documents unknown CLI command "${cmd}" not in PUBLIC_CLI_COMMANDS`);
    }
    for (const cmd of PUBLIC_CLI_COMMANDS) {
      assert.ok(documented.has(cmd), `Public CLI command "${cmd}" is missing from README.md`);
    }
  });
});
