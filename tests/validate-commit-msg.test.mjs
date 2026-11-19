import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { validateCommitMessage } from '../scripts/validate-commit-msg.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SCRIPT = path.join(ROOT, 'scripts', 'validate-commit-msg.mjs');

function runValidator(args = []) {
  try {
    const stdout = execFileSync(process.execPath, [SCRIPT, ...args], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    return { code: 0, stdout, stderr: '' };
  } catch (err) {
    return { code: err.status, stdout: err.stdout || '', stderr: err.stderr || '' };
  }
}

describe('validateCommitMessage programmatic API', () => {
  test('accepts valid Conventional Commits in English', () => {
    const validMessages = [
      'feat: add token refresh rotation',
      'fix(gate): allow ready dependencies in T0 and T2',
      'refactor(core): streamline import resolution under 500 lines',
      'docs: update README with release assembly steps',
      'test(commit-msg): add comprehensive unit test suite',
      'chore: bump dependencies',
      'perf(parser): speed up AST lookup',
      'feat(auth)!: replace legacy cookie auth with bearer tokens',
    ];

    for (const msg of validMessages) {
      const res = validateCommitMessage(msg);
      assert.equal(res.valid, true, `expected "${msg}" to be valid`);
      assert.equal(res.errors.length, 0);
    }
  });

  test('accepts multi-line commits with English bulleted body', () => {
    const msg = [
      'feat(gate): implement anti-slop check in qa runner',
      '',
      '- inspects git diff for as unknown as type evasions',
      '- hooks check into inspectTask before promote to ready',
    ].join('\n');

    const res = validateCommitMessage(msg);
    assert.equal(res.valid, true);
    assert.equal(res.type, 'feat');
    assert.equal(res.subject, 'implement anti-slop check in qa runner');
  });

  test('ignores comments in commit message file', () => {
    const msg = [
      '# Please enter the commit message for your changes.',
      '# Lines starting with "#" will be ignored.',
      '',
      'fix(ux): replace arbitrary text size with text-xs',
      '',
      '# More comments here',
    ].join('\n');

    const res = validateCommitMessage(msg);
    assert.equal(res.valid, true);
    assert.equal(res.type, 'fix');
  });

  test('passes automated git operations and version bumps', () => {
    const bypassed = [
      'Merge branch dev into main',
      'Merge pull request #42 from repo/feat-branch',
      'Merge remote-tracking branch origin/main',
      'v2.7.0',
      'Release v2.7.0',
      '2.7.0',
      'Revert "feat(auth): add token refresh rotation"',
    ];

    for (const msg of bypassed) {
      const res = validateCommitMessage(msg);
      assert.equal(res.valid, true, `expected bypass for "${msg}"`);
    }
  });

  test('rejects empty or whitespace-only messages', () => {
    assert.equal(validateCommitMessage('').valid, false);
    assert.equal(validateCommitMessage('   \n  \t  ').valid, false);
    assert.equal(validateCommitMessage('# only comments\n# more comments').valid, false);
  });

  test('rejects messages that do not follow Conventional Commits syntax', () => {
    const invalid = [
      'update files',
      'fix bugs and refactor code',
      'wip',
      'FEAT: add thing',
      'feature: add thing',
      'fix add missing semicolon',
      'unknown(scope): valid structure but invalid type',
    ];

    for (const msg of invalid) {
      const res = validateCommitMessage(msg);
      assert.equal(res.valid, false, `expected "${msg}" to fail conventional syntax`);
      assert.match(res.errors[0], /does not follow Conventional Commits format/);
    }
  });

  test('rejects Spanish verbs in commit header', () => {
    const spanishHeaders = [
      'feat: agrega nuevo validador de commits',
      'fix(gate): corrige bug en resolucion de dependencias',
      'chore: actualiza dependencias de paquete',
      'refactor: unifica logica de inspeccion de tareas',
      'fix: arregla problema con acentos',
      'docs: anade documentacion sobre git workflow',
      'feat: añade soporte para hooks',
      'style: limpia espacios en blanco',
      'test: pruebas unitarias para el gate',
    ];

    for (const msg of spanishHeaders) {
      const res = validateCommitMessage(msg);
      assert.equal(res.valid, false, `expected Spanish message "${msg}" to be rejected`);
      assert.match(res.errors[0], /Commit header must be 100% in imperative English/);
    }
  });

  test('rejects Spanish grammatical words and accented characters in header', () => {
    const spanishSentences = [
      'feat(auth): rotacion de tokens para usuarios',
      'fix(api): solucion con parametros del sistema',
      'chore: limpieza hacia los archivos temporales',
      'feat: autenticación segura con JWT',
    ];

    for (const msg of spanishSentences) {
      const res = validateCommitMessage(msg);
      assert.equal(res.valid, false, `expected "${msg}" to be rejected`);
      assert.match(res.errors[0], /Commit header must be 100% in imperative English/);
    }
  });
});

describe('validate-commit-msg CLI', () => {
  test('exits 0 with valid --message argument', () => {
    const { code } = runValidator(['--message', 'feat(gate): add commit message guardrail']);
    assert.equal(code, 0);
  });

  test('exits 1 with invalid or Spanish --message argument', () => {
    const { code, stderr } = runValidator(['--message', 'feat(gate): agrega validacion']);
    assert.equal(code, 1);
    assert.match(stderr, /INVALID COMMIT MESSAGE/);
    assert.match(stderr, /imperative English/);
  });

  test('reads commit message from file path (git hook standard)', () => {
    const tmp = path.join(os.tmpdir(), `commit-msg-${Date.now()}.txt`);
    try {
      fs.writeFileSync(tmp, 'fix(parser): handle CRLF line endings correctly\n\nDetailed body.\n', 'utf8');
      const { code } = runValidator([tmp]);
      assert.equal(code, 0);

      fs.writeFileSync(tmp, 'fix: corrige error de lectura\n', 'utf8');
      const failRes = runValidator([tmp]);
      assert.equal(failRes.code, 1);
      assert.match(failRes.stderr, /imperative English/);
    } finally {
      if (fs.existsSync(tmp)) fs.unlinkSync(tmp);
    }
  });

  test('exits 2 when commit message file does not exist', () => {
    const { code, stderr } = runValidator(['non_existent_file.txt']);
    assert.equal(code, 2);
    assert.match(stderr, /File not found/);
  });

  test('exits 0 with --help flag', () => {
    const { code, stdout } = runValidator(['--help']);
    assert.equal(code, 0);
    assert.match(stdout, /Commit Message Validator/);
  });
});

describe('Language and tier-aware commit validation (PLAY-078)', () => {
  test('programmatic API accepts Spanish Conventional Commits when commitLanguage is es, bilingual, or any in lite/standard', () => {
    const spanishMsgs = [
      'feat: agrega soporte para niveles progresivos',
      'fix(init): corrige validación con acentos y ñ',
      'docs: actualiza documentación del proyecto',
    ];

    for (const commitLanguage of ['es', 'bilingual', 'any']) {
      for (const tier of ['lite', 'standard']) {
        for (const msg of spanishMsgs) {
          const res = validateCommitMessage(msg, { commitLanguage, tier });
          assert.equal(res.valid, true, `expected "${msg}" to be valid for ${tier}/${commitLanguage}`);
        }
        assert.equal(validateCommitMessage('feat: add english support', { commitLanguage, tier }).valid, true);
        assert.equal(validateCommitMessage('mensaje sin formato', { commitLanguage, tier }).valid, false);
        assert.equal(validateCommitMessage('feat: agrega soporte — roto', { commitLanguage, tier }).valid, false);
      }
    }
  });

  test('strict tier enforces imperative English even when commitLanguage is es', () => {
    const res = validateCommitMessage('feat: agrega soporte para niveles', { commitLanguage: 'es', tier: 'strict' });
    assert.equal(res.valid, false);
    assert.match(res.errors[0], /imperative English/);
  });

  test('CLI reads commitLanguage and tier from .gripm/playbook-lock.json and .gripm/config.json', () => {
    const liteDir = fs.mkdtempSync(path.join(os.tmpdir(), 'commit-lite-'));
    const stdDir = fs.mkdtempSync(path.join(os.tmpdir(), 'commit-std-'));
    const strictDir = fs.mkdtempSync(path.join(os.tmpdir(), 'commit-strict-'));

    try {
      fs.mkdirSync(path.join(liteDir, '.gripm'), { recursive: true });
      fs.writeFileSync(
        path.join(liteDir, '.gripm', 'playbook-lock.json'),
        JSON.stringify({ tier: 'lite', commitLanguage: 'es', files: {} }),
        'utf8',
      );
      assert.equal(
        runValidator(['--repo', liteDir, '--message', 'feat: agrega validación en español']).code,
        0,
      );
      assert.equal(
        runValidator(['--repo', liteDir, '--message', 'sin formato convencional']).code,
        1,
      );

      fs.mkdirSync(path.join(stdDir, '.gripm'), { recursive: true });
      fs.writeFileSync(
        path.join(stdDir, '.gripm', 'config.json'),
        JSON.stringify({ tier: 'standard', language: 'es' }),
        'utf8',
      );
      assert.equal(
        runValidator(['--repo', stdDir, '--message', 'fix(ui): corrige botón móvil']).code,
        0,
      );

      fs.mkdirSync(path.join(strictDir, '.gripm'), { recursive: true });
      fs.writeFileSync(
        path.join(strictDir, '.gripm', 'config.json'),
        JSON.stringify({ tier: 'strict', language: 'es', commitLanguage: 'es' }),
        'utf8',
      );
      const strictRes = runValidator(['--repo', strictDir, '--message', 'feat: agrega validación']);
      assert.equal(strictRes.code, 1);
      assert.match(strictRes.stderr, /imperative English/);

      assert.equal(
        runValidator(['--lang', 'es', '--tier', 'lite', '--message', 'feat: añade nivel lite']).code,
        0,
      );
      assert.equal(
        runValidator(['--lang', 'invalid', '--message', 'feat: test']).code,
        2,
      );
    } finally {
      for (const d of [liteDir, stdDir, strictDir]) {
        fs.rmSync(d, { recursive: true, force: true });
      }
    }
  });
});

describe('release commit type support (PLAY-089)', () => {
  test('accepts release(vX.Y.Z) and release: headers in imperative English', () => {
    const validReleaseHeaders = [
      'release(v1.2.0): prepare v1.2.0',
      'release(v1.2.0-rc.1): cut release candidate',
      'release: cut v1.2.0',
      'chore(release): prepare v1.2.0',
    ];

    for (const msg of validReleaseHeaders) {
      const res = validateCommitMessage(msg);
      assert.equal(res.valid, true, `expected "${msg}" to be valid`);
      assert.equal(res.errors.length, 0);
    }

    const parsed = validateCommitMessage('release(v1.2.0): prepare v1.2.0');
    assert.equal(parsed.type, 'release');
    assert.equal(parsed.subject, 'prepare v1.2.0');
  });

  test('rejects Spanish and em-dash violations in release commits', () => {
    const spanishRelease = validateCommitMessage('release(v1.2.0): agrega notas de version');
    assert.equal(spanishRelease.valid, false);
    assert.match(spanishRelease.errors[0], /imperative English/);

    const emDashRelease = validateCommitMessage('release(v1.2.0): cut release \u2014 initial');
    assert.equal(emDashRelease.valid, false);
    assert.match(emDashRelease.errors[0], /Anti-Em-Dash violation/);

    const enDashRelease = validateCommitMessage('release: cut v1.2.0 \u2013 hotfix');
    assert.equal(enDashRelease.valid, false);
    assert.match(enDashRelease.errors[0], /Anti-Em-Dash violation/);
  });
});
