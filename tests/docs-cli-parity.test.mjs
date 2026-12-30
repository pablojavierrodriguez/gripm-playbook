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

describe('PLAY-126: CLI & Gate DX Policy and flag/help consistency', () => {
  test('.agents/rules/cli-dx-policy.md codifies all 5 DX invariants and stays repo-local (not synced to consumers)', () => {
    const policyPath = path.join(REPO_ROOT, '.agents', 'rules', 'cli-dx-policy.md');
    const policy = fs.readFileSync(policyPath, 'utf8');
    assert.ok(!/[—–]/.test(policy), 'cli-dx-policy.md must not contain em-dash or en-dash');
    assert.match(policy, /Single Mental Model/i);
    assert.match(policy, /Zero-False-Positive/i);
    assert.match(policy, /N-1 Upgrade/i);
    assert.match(policy, /Real-Environment Contract/i);
    assert.match(policy, /1-Line Actionable Errors/i);

    const manifest = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, '.playbook-manifest.json'), 'utf8'));
    assert.ok(
      !manifest.core.includes('.agents/rules/cli-dx-policy.md'),
      'cli-dx-policy.md must remain repo-local and not be pushed to consumer repos',
    );
  });

  test('playbook help is grouped into 4 clear areas and audit-repo --help uses canonical usage', () => {
    const helpRes = spawnSync(process.execPath, [PLAYBOOK_CLI, 'help'], { encoding: 'utf8' });
    assert.equal(helpRes.status, 0, helpRes.stderr);
    assert.match(helpRes.stdout, /Setup & Hooks:/);
    assert.match(helpRes.stdout, /Verification & Gates:/);
    assert.match(helpRes.stdout, /Audits/);
    assert.match(helpRes.stdout, /Release & Utilities:/);

    const repoHelp = spawnSync(process.execPath, [PLAYBOOK_CLI, 'audit-repo', '--help'], { encoding: 'utf8' });
    assert.equal(repoHelp.status, 0, repoHelp.stderr);
    assert.match(repoHelp.stdout, /Usage:\s+playbook audit-repo/);
  });

  test('--json, --format json, and --format=json work consistently across audit-harness, release audit, and hooks status', () => {
    const commands = [
      ['audit-harness', '--repo', REPO_ROOT],
      ['release', 'audit', '--repo', REPO_ROOT],
      ['hooks', 'status', '--repo', REPO_ROOT],
    ];

    for (const baseArgs of commands) {
      for (const flagArgs of [['--json'], ['--format', 'json'], ['--format=json']]) {
        const res = spawnSync(process.execPath, [PLAYBOOK_CLI, ...baseArgs, ...flagArgs], { encoding: 'utf8' });
        assert.equal(res.status, 0, `${baseArgs.join(' ')} ${flagArgs.join(' ')} failed: ${res.stderr}`);
        assert.doesNotThrow(
          () => JSON.parse(res.stdout),
          `Expected valid JSON for ${baseArgs.join(' ')} ${flagArgs.join(' ')}`,
        );
      }
    }

    const badFmt = spawnSync(process.execPath, [PLAYBOOK_CLI, 'audit-harness', '--format', 'xml'], { encoding: 'utf8' });
    assert.notEqual(badFmt.status, 0, 'Invalid --format value must fail');
  });
});
