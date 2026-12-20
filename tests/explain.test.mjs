import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { ERROR_CATALOG, getErrorCode, toSarifLog } from '../scripts/lib/error-catalog.mjs';
import { formatExplanation } from '../scripts/explain.mjs';
import { inspectTaskStructured } from '../scripts/lib/task-inspection.mjs';
import { inspectDiffStructured } from '../scripts/lib/anti-slop.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const EXPLAIN_BIN = path.join(ROOT, 'scripts', 'explain.mjs');
const GATE_BIN = path.join(ROOT, 'scripts', 'gate-qa.mjs');

describe('PLAY-098: Canonical error catalog, JSON/SARIF output, and playbook explain', () => {
  it('catalog contains unique GATE-XXX, SLOP-XXX, and DRIFT-XXX codes', () => {
    const codes = ERROR_CATALOG.map((e) => e.code);
    assert.equal(new Set(codes).size, codes.length, 'Catalog codes must be unique');
    assert.ok(getErrorCode('GATE-001'));
    assert.ok(getErrorCode('GATE-002'));
    assert.ok(getErrorCode('SLOP-001'));
    assert.ok(getErrorCode('DRIFT-001'));
  });

  it('formatExplanation returns concise (< 20 lines) output with invariant and remediation', () => {
    const entry = getErrorCode('GATE-002');
    const text = formatExplanation(entry);
    const lines = text.split('\n');
    assert.ok(lines.length < 20, `Expected < 20 lines, got ${lines.length}`);
    assert.ok(text.includes('GATE-002'));
    assert.ok(text.includes('Invariant:'));
    assert.ok(text.includes('Remediation:'));
  });

  it('CLI `explain <CODE>` and `--list-codes` work in text and JSON modes', () => {
    const res = spawnSync(process.execPath, [EXPLAIN_BIN, 'GATE-002'], { encoding: 'utf8' });
    assert.equal(res.status, 0);
    assert.ok(res.stdout.includes('GATE-002'));
    assert.ok(res.stdout.includes('Anti-self-certification'));

    const jsonRes = spawnSync(process.execPath, [EXPLAIN_BIN, 'SLOP-001', '--json'], { encoding: 'utf8' });
    assert.equal(jsonRes.status, 0);
    const parsed = JSON.parse(jsonRes.stdout);
    assert.equal(parsed.code, 'SLOP-001');

    const listRes = spawnSync(process.execPath, [EXPLAIN_BIN, '--list-codes', '--json'], { encoding: 'utf8' });
    assert.equal(listRes.status, 0);
    const listParsed = JSON.parse(listRes.stdout);
    assert.equal(listParsed.count, ERROR_CATALOG.length);

    const unknownRes = spawnSync(process.execPath, [EXPLAIN_BIN, 'NOPE-999'], { encoding: 'utf8' });
    assert.equal(unknownRes.status, 1);
  });

  it('inspectTaskStructured and inspectDiffStructured emit canonical codes', () => {
    const diags = inspectTaskStructured(
      {
        file: 'T-001.md',
        frontmatter: { id: 'T-001', status: 'doing', claimed_by: 'antigravity:same', dependencies: ['MISSING-1'] },
        content: '<!-- AC:BEGIN -->\n- [ ] unchecked\n<!-- AC:END -->',
      },
      new Map(),
      { certifier: 'antigravity:same', diffText: 'diff --git a/src/a.ts b/src/a.ts\n+++ b/src/a.ts\n@@ -1,1 +1,1 @@\n+const x = y as unknown as Z;\n' },
    );
    const codes = new Set(diags.map((d) => d.code));
    assert.ok(codes.has('GATE-001'));
    assert.ok(codes.has('GATE-002'));
    assert.ok(codes.has('GATE-003'));
    assert.ok(codes.has('GATE-004'));
    assert.ok(codes.has('SLOP-001'));

    const diffDiags = inspectDiffStructured('diff --git a/src/b.ts b/src/b.ts\n+++ b/src/b.ts\n@@ -10,1 +10,1 @@\n+const z = a as any as B;\n');
    assert.equal(diffDiags.length, 1);
    assert.equal(diffDiags[0].code, 'SLOP-001');
    assert.equal(diffDiags[0].file, 'src/b.ts');
    assert.equal(diffDiags[0].line, 10);
  });

  it('toSarifLog produces valid SARIF v2.1.0 structure', () => {
    const sarif = toSarifLog('@gripm/playbook gate', [
      { code: 'GATE-003', severity: 'error', message: '1 AC unchecked', file: 'backlog/tasks/T-1.md', line: 12 },
    ]);
    assert.equal(sarif.version, '2.1.0');
    assert.equal(sarif.runs[0].results[0].ruleId, 'GATE-003');
    assert.equal(sarif.runs[0].tool.driver.rules[0].id, 'GATE-003');
  });

  it('gate-qa supports --format json and --format sarif on task inspection', () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'playbook-gate-fmt-'));
    try {
      fs.mkdirSync(path.join(tmp, 'backlog', 'tasks'), { recursive: true });
      fs.writeFileSync(
        path.join(tmp, 'backlog', 'tasks', 'T-100 - Test.md'),
        '---\nid: T-100\nstatus: doing\n---\n\n<!-- AC:BEGIN -->\n- [ ] Not done\n<!-- AC:END -->\n',
        'utf8',
      );

      const jsonRes = spawnSync(process.execPath, [GATE_BIN, 'T-100', '--root', tmp, '--no-run', '--format', 'json'], { encoding: 'utf8' });
      assert.equal(jsonRes.status, 1);
      const report = JSON.parse(jsonRes.stdout);
      assert.equal(report.ok, false);
      assert.ok(report.diagnostics.some((d) => d.code === 'GATE-001'));
      assert.ok(report.diagnostics.some((d) => d.code === 'GATE-003'));

      const sarifRes = spawnSync(process.execPath, [GATE_BIN, 'T-100', '--root', tmp, '--no-run', '--format', 'sarif'], { encoding: 'utf8' });
      assert.equal(sarifRes.status, 1);
      const sarif = JSON.parse(sarifRes.stdout);
      assert.equal(sarif.version, '2.1.0');
      assert.ok(sarif.runs[0].results.some((r) => r.ruleId === 'GATE-001'));
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });
});
