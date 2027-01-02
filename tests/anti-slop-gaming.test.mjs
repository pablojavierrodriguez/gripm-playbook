import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { inspectDiffStructured, isTestFilePath } from '../scripts/lib/anti-slop.mjs';
import { getErrorCode, toSarifLog } from '../scripts/lib/error-catalog.mjs';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const EXPLAIN_BIN = path.join(REPO_ROOT, 'scripts', 'explain.mjs');

function buildDiff(filePath, bodyLines) {
  return [
    `diff --git a/${filePath} b/${filePath}`,
    `--- a/${filePath}`,
    `+++ b/${filePath}`,
    '@@ -10,4 +10,4 @@',
    ...bodyLines,
    '',
  ].join('\n');
}

describe('PLAY-119: Mechanical anti-gaming test integrity checks (SLOP-004 & SLOP-005)', () => {
  test('isTestFilePath classifies test files and excludes production files and fixtures', () => {
    assert.equal(isTestFilePath('tests/auth.test.mjs'), true);
    assert.equal(isTestFilePath('src/__tests__/login.spec.ts'), true);
    assert.equal(isTestFilePath('src/utils/math.test.js'), true);
    assert.equal(isTestFilePath('scripts/test-runner.js'), true);
    assert.equal(isTestFilePath('scripts/verify-build.js'), true);

    assert.equal(isTestFilePath('src/auth.ts'), false);
    assert.equal(isTestFilePath('tests/fixtures/react-app/src/App.tsx'), false);
    assert.equal(isTestFilePath('docs/testing.md'), false);
  });

  test('SLOP-004 detects newly added skip/only/todo directives in test files', () => {
    const directives = [
      '+  test.skip("auth", () => {});',
      '+  it.only("focus", () => {});',
      '+  describe.skip("suite", () => {});',
      '+  xit("disabled", () => {});',
      '+  xdescribe("disabled suite", () => {});',
      '+  xtest("disabled test", () => {});',
      '+  fit("focused", () => {});',
      '+  fdescribe("focused suite", () => {});',
      '+  test.todo("later");',
      '+  it.todo("later too");',
    ];

    for (const addedLine of directives) {
      const diff = buildDiff('tests/auth.test.mjs', [addedLine]);
      const diags = inspectDiffStructured(diff);
      assert.equal(diags.length, 1, `Expected SLOP-004 for line: ${addedLine}`);
      assert.equal(diags[0].code, 'SLOP-004');
      assert.equal(diags[0].file, 'tests/auth.test.mjs');
      assert.equal(diags[0].line, 10);
    }
  });

  test('SLOP-004 produces zero false positives on comments, string fixtures, or non-test files', () => {
    const testCommentsAndStrings = buildDiff('tests/anti-slop.test.mjs', [
      '+  // never add test.skip() or it.only() in tests',
      '+  const fixture = "test.skip(\'x\', () => {})";',
      '+  assert.ok(fixture.length > 0);',
    ]);
    assert.deepEqual(inspectDiffStructured(testCommentsAndStrings), []);

    const prodFile = buildDiff('src/stream.ts', [
      '+  query.skip(10).only("id");',
    ]);
    assert.deepEqual(inspectDiffStructured(prodFile), []);
  });

  test('SLOP-005 detects net assertion removal in modified test files', () => {
    const diffAssert = buildDiff('tests/api.test.mjs', [
      '-  assert.equal(res.status, 200);',
      '-  assert.ok(res.body.ok);',
      '+  assert.ok(res);',
    ]);
    const diags = inspectDiffStructured(diffAssert);
    assert.equal(diags.length, 1);
    assert.equal(diags[0].code, 'SLOP-005');
    assert.equal(diags[0].file, 'tests/api.test.mjs');
    assert.match(diags[0].message, /removed 2, added 1/);

    const diffExpect = buildDiff('src/app.spec.ts', [
      '-  expect(total).toBe(42);',
      '+  console.log(total);',
    ]);
    const expectDiags = inspectDiffStructured(diffExpect);
    assert.equal(expectDiags.length, 1);
    assert.equal(expectDiags[0].code, 'SLOP-005');
  });

  test('SLOP-005 produces zero false positives when assertions are replaced (added >= removed) or in non-test files', () => {
    const refactored = buildDiff('tests/api.test.mjs', [
      '-  assert.equal(res.status, 200);',
      '+  assert.strictEqual(res.status, 200);',
      '+  assert.ok(res.ok);',
    ]);
    assert.deepEqual(inspectDiffStructured(refactored), []);

    const nonTest = buildDiff('src/validator.ts', [
      '-  assert(value > 0);',
      '+  if (value <= 0) throw new Error("bad");',
    ]);
    assert.deepEqual(inspectDiffStructured(nonTest), []);
  });

  test('SLOP-004 and SLOP-005 are registered in error-catalog, playbook explain, and SARIF output', () => {
    for (const code of ['SLOP-004', 'SLOP-005']) {
      const entry = getErrorCode(code);
      assert.ok(entry, `Missing catalog entry for ${code}`);
      assert.equal(entry.category, 'slop');
      assert.ok(entry.remediation.length > 0);

      const explainRes = spawnSync(process.execPath, [EXPLAIN_BIN, code, '--json'], { encoding: 'utf8' });
      assert.equal(explainRes.status, 0, explainRes.stderr || explainRes.stdout);
      const parsed = JSON.parse(explainRes.stdout);
      assert.equal(parsed.code, code);
    }

    const diff = buildDiff('tests/gaming.test.mjs', [
      '-  assert.equal(1, 1);',
      '+  test.skip("bypassed", () => {});',
    ]);
    const diags = inspectDiffStructured(diff);
    const sarif = toSarifLog('@gripm/playbook verify', diags);
    const ruleIds = new Set(sarif.runs[0].results.map((r) => r.ruleId));
    assert.ok(ruleIds.has('SLOP-004'));
    assert.ok(ruleIds.has('SLOP-005'));
  });

  test('B2: SLOP-004 detects test.only / test.skip in brand-new UNTRACKED test files without git add', (t) => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'pb-untracked-slop004-'));
    t.after(() => fs.rmSync(tmp, { recursive: true, force: true }));

    spawnSync('git', ['init', '-q'], { cwd: tmp });
    fs.writeFileSync(path.join(tmp, 'package.json'), JSON.stringify({ name: 'untracked-test', scripts: { test: 'node -e "process.exit(0)"' } }), 'utf8');
    fs.mkdirSync(path.join(tmp, 'tests'), { recursive: true });
    fs.writeFileSync(path.join(tmp, 'tests', 'new-feature.test.mjs'), 'import test from "node:test";\ntest.only("shortcut", () => {});\n', 'utf8');

    const gateBin = path.join(REPO_ROOT, 'scripts', 'gate-qa.mjs');
    const res = spawnSync(process.execPath, [gateBin, '--diff', '--root', tmp], { encoding: 'utf8' });
    assert.equal(res.status, 1, 'verify must fail on untracked test file containing test.only');
    assert.match(res.stdout + res.stderr, /SLOP-004/);
    assert.match(res.stdout + res.stderr, /tests\/new-feature\.test\.mjs/);
  });

  test('B4: verify fails with UNVERIFIED by default (exits 0 with --allow-unverified / --fast) and rejects 0-test suites', (t) => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'pb-unverified-'));
    t.after(() => fs.rmSync(tmp, { recursive: true, force: true }));

    spawnSync('git', ['init', '-q'], { cwd: tmp });
    fs.writeFileSync(path.join(tmp, 'package.json'), JSON.stringify({ name: 'empty-scripts-app', version: '1.0.0' }), 'utf8');
    fs.mkdirSync(path.join(tmp, 'src'), { recursive: true });
    fs.writeFileSync(path.join(tmp, 'src', 'index.js'), 'export const ok = true;\n', 'utf8');

    const gateBin = path.join(REPO_ROOT, 'scripts', 'gate-qa.mjs');
    const defaultRes = spawnSync(process.execPath, [gateBin, '--diff', '--root', tmp], { encoding: 'utf8' });
    assert.equal(defaultRes.status, 1, 'verify must exit 1 when no typecheck/tests/build ran');
    assert.match(defaultRes.stdout, /VERIFY UNVERIFIED/);

    const allowRes = spawnSync(process.execPath, [gateBin, '--diff', '--allow-unverified', '--root', tmp], { encoding: 'utf8' });
    assert.equal(allowRes.status, 0, 'verify --allow-unverified should exit 0');
    assert.match(allowRes.stdout, /VERIFY UNVERIFIED/);

    const fastRes = spawnSync(process.execPath, [gateBin, '--diff', '--fast', '--root', tmp], { encoding: 'utf8' });
    assert.equal(fastRes.status, 0, 'verify --fast should exit 0 on clean static diff');
    assert.match(fastRes.stdout, /FAST DIFF CHECK PASSED/);

    // Suite with 0 tests must fail the test step instead of passing silently
    fs.writeFileSync(
      path.join(tmp, 'package.json'),
      JSON.stringify({ name: 'zero-tests-app', version: '1.0.0', scripts: { test: 'node --test' } }),
      'utf8',
    );
    const zeroRes = spawnSync(process.execPath, [gateBin, '--diff', '--root', tmp], { encoding: 'utf8' });
    assert.equal(zeroRes.status, 1, 'zero-test suite must not pass verification');
    assert.match(zeroRes.stdout + zeroRes.stderr, /0 tests/);
  });

  test('B5: GATE-002 suggests --as / --solo and --solo overrides self-certification for solo devs', (t) => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'pb-solo-gate-'));
    t.after(() => fs.rmSync(tmp, { recursive: true, force: true }));

    spawnSync('git', ['init', '-q'], { cwd: tmp });
    fs.writeFileSync(
      path.join(tmp, 'package.json'),
      JSON.stringify({
        name: 'solo-app',
        version: '1.0.0',
        scripts: { validate: 'node -e "process.exit(0)"', test: 'node --test tests/*.test.mjs' },
      }),
    );
    fs.mkdirSync(path.join(tmp, 'tests'), { recursive: true });
    fs.writeFileSync(
      path.join(tmp, 'tests', 'a.test.mjs'),
      "import test from 'node:test';\nimport assert from 'node:assert/strict';\ntest('ok', () => assert.ok(true));\n",
    );
    fs.mkdirSync(path.join(tmp, 'backlog', 'tasks'), { recursive: true });
    fs.writeFileSync(
      path.join(tmp, 'backlog', 'tasks', 'SOLO-1.md'),
      [
        '---',
        'id: SOLO-1',
        'title: Solo task',
        'status: review',
        'claimed_by: human:tester',
        '---',
        '<!-- AC:BEGIN -->',
        '- [x] Works',
        '<!-- AC:END -->',
        '',
      ].join('\n'),
    );

    const gateBin = path.join(REPO_ROOT, 'scripts', 'gate-qa.mjs');
    const blocked = spawnSync(process.execPath, [gateBin, 'SOLO-1', '--root', tmp, '--as', 'human:tester'], { encoding: 'utf8' });
    assert.equal(blocked.status, 1);
    assert.match(blocked.stdout, /GATE-002/);
    assert.match(blocked.stdout, /--solo/);

    const soloOk = spawnSync(process.execPath, [gateBin, 'SOLO-1', '--autonomous', '--root', tmp, '--solo'], { encoding: 'utf8' });
    assert.equal(soloOk.status, 0, soloOk.stdout + soloOk.stderr);
    assert.match(soloOk.stdout, /GATE PASSED/);
  });

  test('R1 (PLAY-127): --allow-unverified must never bypass anti-slop failures when no test/typecheck/build scripts exist', (t) => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'pb-r1-bypass-'));
    t.after(() => fs.rmSync(tmp, { recursive: true, force: true }));

    spawnSync('git', ['init', '-q'], { cwd: tmp });
    fs.writeFileSync(path.join(tmp, 'package.json'), JSON.stringify({ name: 'no-scripts-slop', version: '1.0.0' }), 'utf8');
    fs.mkdirSync(path.join(tmp, 'src'), { recursive: true });
    fs.writeFileSync(path.join(tmp, 'src', 'bad.ts'), '// @ts-ignore\nexport const broken = 1;\n', 'utf8');

    const gateBin = path.join(REPO_ROOT, 'scripts', 'gate-qa.mjs');

    // Text mode with --allow-unverified must still exit 1 and report VERIFY FAILED (not VERIFY UNVERIFIED)
    const allowRes = spawnSync(process.execPath, [gateBin, '--diff', '--allow-unverified', '--root', tmp], { encoding: 'utf8' });
    assert.equal(allowRes.status, 1, 'SLOP-002 + --allow-unverified must exit 1');
    assert.match(allowRes.stdout, /SLOP-002/);
    assert.match(allowRes.stdout, /VERIFY FAILED/);
    assert.doesNotMatch(allowRes.stdout, /VERIFY UNVERIFIED/);
    assert.doesNotMatch(allowRes.stdout, /static diff\/LOC\/UX checks passed/);

    // Default mode without --allow-unverified must also report VERIFY FAILED rather than false "static checks passed"
    const defaultRes = spawnSync(process.execPath, [gateBin, '--diff', '--root', tmp], { encoding: 'utf8' });
    assert.equal(defaultRes.status, 1, 'SLOP-002 must exit 1');
    assert.match(defaultRes.stdout, /VERIFY FAILED/);
    assert.doesNotMatch(defaultRes.stdout, /static diff\/LOC\/UX checks passed/);

    // JSON mode with --allow-unverified must report ok: false, exitCode: 1, and SLOP-002
    const jsonRes = spawnSync(process.execPath, [gateBin, '--diff', '--allow-unverified', '--format', 'json', '--root', tmp], { encoding: 'utf8' });
    assert.equal(jsonRes.status, 1, 'JSON mode SLOP-002 + --allow-unverified must exit 1');
    const parsed = JSON.parse(jsonRes.stdout);
    assert.equal(parsed.ok, false);
    assert.equal(parsed.exitCode, 1);
    assert.ok(parsed.diagnostics.some((d) => d.code === 'SLOP-002'));
  });
});
