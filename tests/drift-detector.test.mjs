import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { detectSpecToCodeDrift, checkTaskScopeDrift } from '../scripts/lib/drift-detector.mjs';
import { scanCodebase } from '../scripts/audit-engine.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const AUDIT_BIN = path.join(ROOT, 'scripts', 'audit-engine.mjs');

function makeTempRepo() {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'playbook-drift-'));
  fs.mkdirSync(path.join(tmp, 'src'), { recursive: true });
  fs.mkdirSync(path.join(tmp, 'docs', 'adr'), { recursive: true });
  fs.mkdirSync(path.join(tmp, '.agents', 'rules'), { recursive: true });
  fs.mkdirSync(path.join(tmp, 'backlog', 'tasks'), { recursive: true });
  fs.writeFileSync(path.join(tmp, 'src', 'real.ts'), 'export const ok = true;\n', 'utf8');
  fs.writeFileSync(
    path.join(tmp, 'package.json'),
    JSON.stringify({ name: 'drift-fixture', scripts: { test: 'node --test', build: 'echo ok' } }, null, 2),
    'utf8',
  );
  return tmp;
}

describe('PLAY-099: Headless Spec-to-Code Drift detector', () => {
  it('detects broken paths (DRIFT-001) and missing npm scripts (DRIFT-002) in living docs', () => {
    const tmp = makeTempRepo();
    try {
      fs.writeFileSync(
        path.join(tmp, 'docs', 'ARCHITECTURE.md'),
        [
          '# Architecture',
          'Real module: `src/real.ts`.',
          'Removed module: `src/ghost.ts`.',
          'Broken link: [Old Doc](docs/missing-doc.md).',
          'Real script: `npm run test`.',
          'Renamed script: `npm run legacy:lint`.',
        ].join('\n'),
        'utf8',
      );

      const res = detectSpecToCodeDrift(tmp);
      assert.equal(res.passed, false);
      const codes = res.diagnostics.map((d) => d.code);
      assert.equal(codes.filter((c) => c === 'DRIFT-001').length, 2);
      assert.equal(codes.filter((c) => c === 'DRIFT-002').length, 1);
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  it('ignores fenced code example blocks, placeholders, and superseded/obsolete ADRs', () => {
    const tmp = makeTempRepo();
    try {
      fs.writeFileSync(
        path.join(tmp, 'docs', 'adr', 'ADR-001-old.md'),
        '# ADR-001\nStatus: Superseded\n\nReferences `src/deleted-old.ts` and `npm run old:cmd`.\n',
        'utf8',
      );
      fs.writeFileSync(
        path.join(tmp, '.agents', 'rules', 'clean.md'),
        [
          '# Clean Rule',
          'Valid ref: `src/real.ts` and `npm run build`.',
          'Placeholder ref: `src/<module>/index.ts` and `docs/releases/vX.Y.Z.md`.',
          '```bash',
          'npm run non-existent-example',
          'cat src/illustrative-only.ts',
          '```',
        ].join('\n'),
        'utf8',
      );

      const res = detectSpecToCodeDrift(tmp);
      assert.equal(res.driftCount, 0, `Expected 0 drift issues, got: ${JSON.stringify(res.diagnostics)}`);
      assert.equal(res.passed, true);
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  it('contrasts task frontmatter scope/files against changed files (DRIFT-003 & DRIFT-004)', () => {
    const res = checkTaskScopeDrift(
      '/tmp',
      { files: ['src/auth.ts', 'src/session.ts'] },
      { changedFiles: ['src/auth.ts', 'src/billing.ts', 'backlog/tasks/T-1.md'], strict: false },
    );
    assert.equal(res.configured, true);
    assert.ok(res.diagnostics.some((d) => d.code === 'DRIFT-003' && d.message.includes('src/session.ts')));
    assert.ok(res.diagnostics.some((d) => d.code === 'DRIFT-004' && d.message.includes('src/billing.ts')));
    assert.ok(!res.diagnostics.some((d) => d.message.includes('backlog/tasks/T-1.md')));
  });

  it('integrates drift into audit-engine scanCodebase JSON and SARIF outputs', async () => {
    const tmp = makeTempRepo();
    try {
      fs.writeFileSync(path.join(tmp, 'DOMAIN.md'), '# Domain\nSee `src/missing-domain.ts`.\n', 'utf8');
      const report = await scanCodebase(tmp);
      assert.equal(report.summary.driftCount, 1);
      assert.equal(report.drift.diagnostics[0].code, 'DRIFT-001');

      const sarifRes = spawnSync(process.execPath, [AUDIT_BIN, '--repo', tmp, '--format', 'sarif'], { encoding: 'utf8' });
      assert.equal(sarifRes.status, 0);
      const sarif = JSON.parse(sarifRes.stdout);
      assert.equal(sarif.version, '2.1.0');
      assert.ok(sarif.runs[0].results.some((r) => r.ruleId === 'DRIFT-001'));
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });
});
