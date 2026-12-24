import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { parseActionEnv, runGithubAction } from '../scripts/github-action.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ACTION_YML = path.join(ROOT, 'action.yml');
const RUNNER_SCRIPT = path.join(ROOT, 'scripts', 'github-action.mjs');

function makeTempDir(prefix) {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

test('action.yml defines a secure composite action with SARIF upload and required inputs/outputs', () => {
  assert.equal(fs.existsSync(ACTION_YML), true, 'root action.yml must exist');
  const raw = fs.readFileSync(ACTION_YML, 'utf8');

  assert.doesNotMatch(raw, /[\u2013\u2014]/, 'action.yml must follow Standard Hyphen Rule (no em-dash or en-dash)');
  assert.match(raw, /web-core,\s*mobile-shell,\s*editorial-hygiene/, 'action.yml must document canonical audit-ux profiles');
  assert.match(raw, /using:\s*'composite'/);
  assert.match(raw, /uses:\s*github\/codeql-action\/upload-sarif@v3/);
  assert.match(raw, /scripts\/github-action\.mjs/);

  for (const input of ['path:', 'strict:', 'sarif-file:', 'upload-sarif:', 'run-ux-audit:', 'ux-profile:', 'step-summary:']) {
    assert.ok(raw.includes(input), `action.yml missing input ${input}`);
  }
  for (const output of ['score:', 'sarif-file:', 'critical-count:', 'drift-count:', 'ux-errors:', 'passed:']) {
    assert.ok(raw.includes(output), `action.yml missing output ${output}`);
  }

  // Security invariant: never interpolate ${{ inputs.* }} directly inside shell run: commands
  const runLines = raw.split('\n').filter((line) => /^\s*run:\s*/.test(line));
  assert.ok(runLines.length > 0, 'action.yml must declare at least one run step');
  for (const line of runLines) {
    assert.doesNotMatch(line, /\$\{\{\s*inputs\./, `Unsafe input interpolation in shell run line: ${line}`);
  }
});

test('runGithubAction audits a clean repo, writes valid SARIF 2.1.0, GITHUB_OUTPUT, and GITHUB_STEP_SUMMARY', async () => {
  const tmp = makeTempDir('gripm-action-clean-');
  try {
    fs.mkdirSync(path.join(tmp, 'src'), { recursive: true });
    fs.writeFileSync(path.join(tmp, 'package.json'), JSON.stringify({ name: 'clean-fixture', scripts: { test: 'node --test' } }));
    fs.writeFileSync(path.join(tmp, 'src', 'index.js'), 'export const add = (a, b) => a + b;\n');

    const sarifFile = path.join(tmp, 'out', 'report.sarif');
    const githubOutput = path.join(tmp, 'github_output.txt');
    const githubSummary = path.join(tmp, 'github_summary.md');
    const logs = [];

    const result = await runGithubAction(
      {
        targetPath: tmp,
        strict: false,
        sarifFile,
        runUxAudit: false,
        stepSummary: true,
        githubOutput,
        githubStepSummary: githubSummary,
      },
      (msg) => logs.push(msg)
    );

    assert.equal(result.exitCode, 0);
    assert.equal(result.passed, true);
    assert.equal(result.criticalCount, 0);
    assert.equal(result.uxErrors, 0);
    assert.ok(result.score >= 80, `Expected high health score, got ${result.score}`);

    const sarif = JSON.parse(fs.readFileSync(sarifFile, 'utf8'));
    assert.equal(sarif.version, '2.1.0');
    assert.equal(sarif.runs.length, 1);
    assert.equal(sarif.runs[0].results.length, 0);

    const outContent = fs.readFileSync(githubOutput, 'utf8');
    assert.match(outContent, /^score=\d+/m);
    assert.match(outContent, /^critical-count=0$/m);
    assert.match(outContent, /^passed=true$/m);

    const summaryContent = fs.readFileSync(githubSummary, 'utf8');
    assert.match(summaryContent, /## Gripm Playbook Audit/);
    assert.match(summaryContent, /\*\*Health Score\*\*/);
    assert.doesNotMatch(summaryContent, /[\u2013\u2014]/, 'Step summary must not contain em-dash or en-dash');
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('runGithubAction handles quality suppressions in non-strict (exit 0) vs strict (exit 1) while still emitting SARIF', async () => {
  const tmp = makeTempDir('gripm-action-dirty-');
  try {
    fs.mkdirSync(path.join(tmp, 'src'), { recursive: true });
    fs.writeFileSync(path.join(tmp, 'package.json'), JSON.stringify({ name: 'dirty-fixture' }));
    fs.writeFileSync(
      path.join(tmp, 'src', 'bad.ts'),
      '// ' + '@' + 'ts-ignore\nexport const unsafe: any = 42;\n'
    );

    const sarifNonStrict = path.join(tmp, 'non-strict.sarif');
    const resNonStrict = await runGithubAction(
      { targetPath: tmp, strict: false, sarifFile: sarifNonStrict, stepSummary: false },
      () => {}
    );
    assert.equal(resNonStrict.exitCode, 0);
    assert.equal(resNonStrict.passed, false);
    assert.equal(resNonStrict.criticalCount, 1);

    const sarifStrict = path.join(tmp, 'strict.sarif');
    const outStrict = path.join(tmp, 'out.txt');
    const resStrict = await runGithubAction(
      { targetPath: tmp, strict: true, sarifFile: sarifStrict, githubOutput: outStrict, stepSummary: false },
      () => {}
    );
    assert.equal(resStrict.exitCode, 1);
    assert.equal(resStrict.passed, false);
    assert.equal(fs.existsSync(sarifStrict), true, 'SARIF file must still be written in strict failure mode');

    const sarif = JSON.parse(fs.readFileSync(sarifStrict, 'utf8'));
    assert.ok(sarif.runs[0].results.some((r) => r.ruleId === 'SLOP-002'), 'SARIF must record SLOP-002 suppression');
    assert.match(fs.readFileSync(outStrict, 'utf8'), /^passed=false$/m);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('runGithubAction supports opt-in runUxAudit and CLI invocation exits cleanly', async () => {
  const tmp = makeTempDir('gripm-action-ux-');
  try {
    fs.mkdirSync(path.join(tmp, 'src'), { recursive: true });
    fs.writeFileSync(path.join(tmp, 'package.json'), JSON.stringify({ name: 'ux-fixture' }));
    fs.writeFileSync(path.join(tmp, 'src', 'Button.tsx'), 'export function Button() { return <button type="button">OK</button>; }\n');

    const sarifFile = path.join(tmp, 'ux.sarif');
    const res = await runGithubAction(
      { targetPath: tmp, strict: false, sarifFile, runUxAudit: true, uxProfile: 'all', stepSummary: false },
      () => {}
    );
    assert.equal(res.exitCode, 0);
    assert.ok(res.uxReport !== null, 'uxReport must be populated when runUxAudit is true');
    assert.equal(typeof res.uxErrors, 'number');

    // Direct CLI invocation smoke test (anti-hanging check)
    const cliSarif = path.join(tmp, 'cli.sarif');
    const stdout = execFileSync(process.execPath, [RUNNER_SCRIPT], {
      cwd: tmp,
      env: {
        ...process.env,
        INPUT_PATH: tmp,
        INPUT_STRICT: 'false',
        INPUT_SARIF_FILE: cliSarif,
        INPUT_STEP_SUMMARY: 'false',
        GITHUB_OUTPUT: '',
        GITHUB_STEP_SUMMARY: '',
      },
      encoding: 'utf8',
      timeout: 5000,
    });
    assert.match(stdout, /gripm-playbook audit: Health Score/);
    assert.equal(fs.existsSync(cliSarif), true);

    const parsed = parseActionEnv({ INPUT_STRICT: 'true', INPUT_MAX_LINES: '800' });
    assert.equal(parsed.strict, true);
    assert.equal(parsed.maxLines, 800);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});
