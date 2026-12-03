import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { inspectTask, loadTasks, mutateTaskFrontmatter, readFrontmatter, resolveActor, resolvePyramid, syncConsolidatedBacklog } from '../scripts/gate-qa.mjs';
import { inspectDiffText, isTestOrFixturePath } from '../scripts/lib/anti-slop.mjs';
import { DEFAULT_STEP_TIMEOUT_MS, resolveStepTimeoutMs, runPyramidStep } from '../scripts/lib/pyramid.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const GATE = path.join(ROOT, 'scripts', 'gate-qa.mjs');

/** Builds a task file in a throwaway directory and returns its path. */
function makeTask({ id = 'PLAY-900', status = 'review', acs, dependencies = [], extra = '' } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gate-'));
  const file = path.join(dir, `${id}.md`);

  const depLines = dependencies.length
    ? `dependencies:\n${dependencies.map((dep) => `  - ${dep}`).join('\n')}`
    : 'dependencies: []';

  const criteria = acs ?? ['- [x] #1 done', '- [x] #2 done'];

  fs.writeFileSync(
    file,
    [
      '---',
      `id: ${id}`,
      `title: "Fixture"`,
      `status: ${status}`,
      `created_date: '2026-10-12'`,
      `updated_date: '2026-10-12'`,
      depLines,
      extra,
      'priority: high',
      '---',
      '',
      '## Description',
      '',
      '<!-- SECTION:DESCRIPTION:BEGIN -->',
      'x',
      '<!-- SECTION:DESCRIPTION:END -->',
      '',
      '## Acceptance Criteria',
      '',
      '<!-- AC:BEGIN -->',
      ...criteria,
      '<!-- AC:END -->',
      '',
    ].join('\n'),
  );

  return { dir, file };
}

/**
 * Parses a task file with the production parser and inspects it.
 *
 * This deliberately does NOT reimplement the frontmatter parser: a forked copy
 * can agree with a broken original and hide the bug. See PLAY-010 — a test that
 * passes for the wrong reason is a defect.
 */
function inspectFile(file, siblings = []) {
  const content = fs.readFileSync(file, 'utf8');
  return inspectTask({ content, frontmatter: readFrontmatter(content) }, new Map(siblings));
}

/** Runs the gate CLI and returns { code, stdout } without throwing. */
function runGate(args) {
  try {
    const stdout = execFileSync(process.execPath, [GATE, ...args], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    return { code: 0, stdout };
  } catch (err) {
    if (err.status === undefined) throw err;
    return { code: err.status, stdout: `${err.stdout || ''}${err.stderr || ''}` };
  }
}

describe('task inspection', () => {
  test('a complete task in review passes inspection', () => {
    const { file } = makeTask();
    assert.deepEqual(inspectFile(file), []);
  });

  test('rejects a task whose status is not review', () => {
    const { file } = makeTask({ status: 'doing' });
    const failures = inspectFile(file);
    assert.equal(failures.length, 1);
    assert.match(failures[0], /status is "doing"/);
  });

  test('rejects unchecked acceptance criteria and names them', () => {
    const { file } = makeTask({ acs: ['- [x] #1 ok', '- [ ] #2 not done', '- [ ] #3 also open'] });
    const failures = inspectFile(file);
    assert.equal(failures.length, 1);
    assert.match(failures[0], /2 of 3 acceptance criteria are still unchecked/);
    assert.match(failures[0], /#2 not done/);
    assert.match(failures[0], /#3 also open/);
  });

  test('parses values from a CRLF checkout without absorbing the carriage return', () => {
    const { dir, file } = makeTask();
    fs.writeFileSync(file, fs.readFileSync(file, 'utf8').replace(/\n/g, '\r\n'));

    // loadTasks is the parser under test; do not reimplement it here.
    const parsed = loadTasks(dir).tasks.get('PLAY-900');
    assert.ok(parsed, 'a CRLF task file must still parse');
    assert.equal(parsed.frontmatter.status, 'review', 'status must not be parsed as "review\\r"');
    assert.deepEqual(parsed.frontmatter.dependencies, []);
  });

  test('rejects a task with no AC block at all', () => {
    const { file } = makeTask();
    const stripped = fs
      .readFileSync(file, 'utf8')
      .replace('<!-- AC:BEGIN -->', '')
      .replace('<!-- AC:END -->', '');
    fs.writeFileSync(file, stripped);
    assert.match(inspectFile(file)[0], /no <!-- AC:BEGIN -->/);
  });

  test('rejects an empty AC block', () => {
    const { file } = makeTask({ acs: [] });
    assert.match(inspectFile(file)[0], /acceptance criteria block is empty/);
  });
});

describe('dependency gate (PLAY-016 AC #3)', () => {
  test('accepts dependencies that are all done', () => {
    const { file } = makeTask({ dependencies: ['PLAY-001', 'PLAY-002'] });
    const siblings = [
      ['PLAY-001', { file: 'a.md', content: '', frontmatter: { status: 'done' } }],
      ['PLAY-002', { file: 'b.md', content: '', frontmatter: { status: 'done' } }],
    ];
    assert.deepEqual(inspectFile(file, siblings), []);
  });

  test('accepts dependencies that are in ready (same release candidate)', () => {
    const { file } = makeTask({ dependencies: ['PLAY-001', 'PLAY-002'] });
    const siblings = [
      ['PLAY-001', { file: 'a.md', content: '', frontmatter: { status: 'ready' } }],
      ['PLAY-002', { file: 'b.md', content: '', frontmatter: { status: 'done' } }],
    ];
    assert.deepEqual(inspectFile(file, siblings), []);
  });

  test('rejects a dependency that is not done and names it', () => {
    const { file } = makeTask({ dependencies: ['PLAY-007'] });
    const siblings = [['PLAY-007', { file: 'c.md', content: '', frontmatter: { status: 'draft' } }]];
    const failures = inspectFile(file, siblings);
    assert.equal(failures.length, 1);
    assert.match(failures[0], /dependency "PLAY-007" is "draft"/);
  });

  test('a duplicate dependencies key fails closed', () => {
    const { file } = makeTask();
    fs.writeFileSync(
      file,
      fs.readFileSync(file, 'utf8').replace('dependencies: []', 'dependencies: []\ndependencies:\n  - PLAY-007'),
    );
    const parsed = readFrontmatter(fs.readFileSync(file, 'utf8'));
    // Both defences must hold: collectList refuses to pick a winner between two
    // top-level keys, AND the duplicate-key guard rejects the document. Assert
    // each separately so a revert of either one is observable.
    assert.deepEqual(parsed.dependencies, [], 'an ambiguous key must not resolve to a list');
    assert.deepEqual(parsed.__duplicateKeys, ['dependencies']);

    const failures = inspectFile(file);
    assert.ok(
      failures.some((f) => /duplicate frontmatter key/.test(f)),
      'a duplicate key must be reported, not silently resolved',
    );
  });

  test('two top-level dependency declarations resolve to no list at all', () => {
  // Asserts collectList's refusal to pick a winner in isolation: no duplicate
  // key here, so the __duplicateKeys guard is not what rejects it. The only
  // thing standing between this document and a silently-shadowed list is
  // collectList returning nothing when the key count is not exactly one.
  const single = readFrontmatter('---\nid: X\ndependencies:\n  - PLAY-001\n---\n');
  assert.deepEqual(single.dependencies, ['PLAY-001'], 'one key must resolve normally');

  const doubled = readFrontmatter('---\nid: X\ndependencies:\n  - PLAY-001\ndependencies:\n  - PLAY-002\n---\n');
  assert.deepEqual(doubled.dependencies, [], 'two keys must resolve to nothing, never to the first');
});

test('a nested dependencies key fails closed', () => {
    const { file } = makeTask();
    fs.writeFileSync(
      file,
      fs.readFileSync(file, 'utf8').replace('dependencies: []', 'meta:\n  dependencies:\n    - PLAY-007'),
    );
    const failures = inspectFile(file);
    assert.ok(
      failures.some((f) => /nested under another key/.test(f)),
      'a nested key must be reported, not silently ignored',
    );
  });

  test('rejects a dependency that does not exist on disk', () => {
    const { file } = makeTask({ dependencies: ['PLAY-404'] });
    assert.match(inspectFile(file)[0], /dependency "PLAY-404" does not exist/);
  });

  test('a capitalised Dependencies key cannot void the gate', () => {
    const { file } = makeTask();
    fs.writeFileSync(file, fs.readFileSync(file, 'utf8').replace('dependencies: []', 'Dependencies:\n  - PLAY-007'));
    // Assert the resolved list directly: a done dependency proves the key was
    // parsed. Asserting only "it failed" would pass even if the key were
    // ignored, because PLAY-007 is not done.
    const parsed = readFrontmatter(fs.readFileSync(file, 'utf8'));
    assert.deepEqual(parsed.dependencies, ['PLAY-007'], 'Dependencies: must parse case-insensitively');

    const done = [['PLAY-007', { file: 'c.md', content: '', frontmatter: { status: 'done' } }]];
    assert.deepEqual(inspectFile(file, done), [], 'a done dependency under a capitalised key must pass');
  });

  test('whitespace before the colon cannot void the gate', () => {
    const { file } = makeTask();
    fs.writeFileSync(file, fs.readFileSync(file, 'utf8').replace('dependencies: []', 'dependencies :\n  - PLAY-007'));
    const parsed = readFrontmatter(fs.readFileSync(file, 'utf8'));
    assert.deepEqual(parsed.dependencies, ['PLAY-007'], '"dependencies :" must still parse');

    const done = [['PLAY-007', { file: 'c.md', content: '', frontmatter: { status: 'done' } }]];
    assert.deepEqual(inspectFile(file, done), []);
  });

  test('quoted block-list items are unquoted, as in production', () => {
    const { file } = makeTask();
    fs.writeFileSync(file, fs.readFileSync(file, 'utf8').replace('dependencies: []', 'dependencies:\n  - "PLAY-001"'));
    const siblings = [['PLAY-001', { file: 'a.md', content: '', frontmatter: { status: 'done' } }]];
    assert.deepEqual(inspectFile(file, siblings), []);
  });
});

describe('blocked invariant (PLAY-016 AC #2)', () => {
  test('rejects status blocked without a blocked_reason', () => {
    const { file } = makeTask({ status: 'blocked' });
    const failures = inspectFile(file);
    assert.ok(failures.some((f) => /blocked_reason is missing or empty/.test(f)));
  });

  test('rejects a whitespace-only blocked_reason', () => {
    const { file } = makeTask({ status: 'blocked', extra: 'blocked_reason: "   "' });
    assert.ok(
      inspectFile(file).some((f) => /blocked_reason is missing or empty/.test(f)),
      'whitespace is not a reason',
    );
  });

  test('accepts status blocked with a reason', () => {
    const { file } = makeTask({ status: 'blocked', extra: 'blocked_reason: "waiting on API"' });
    const failures = inspectFile(file);
    assert.ok(failures.every((f) => !/blocked_reason/.test(f)));
  });

  test('rejects a blocked_reason set on a task that is not blocked', () => {
    const { file } = makeTask({ status: 'review', extra: 'blocked_reason: "stale field"' });
    assert.match(inspectFile(file)[0], /blocked_reason is set but status is not "blocked"/);
  });
});

describe('unblock guard (PLAY-016 AC #4)', () => {
  test('an item with no id cannot be certified', () => {
    const { file } = makeTask();
    const stripped = fs.readFileSync(file, 'utf8').replace(/^id: PLAY-900$/m, 'id:');
    fs.writeFileSync(file, stripped);
    assert.ok(
      inspectFile(file).some((f) => /declares no "id"/.test(f)),
      'an unidentifiable item must not reach ready, where releases cite the id',
    );
  });

  test('a whitespace-only id is not an id', () => {
    const { file } = makeTask();
    fs.writeFileSync(file, fs.readFileSync(file, 'utf8').replace(/^id: PLAY-900$/m, 'id: "   "'));
    assert.ok(
      inspectFile(file).some((f) => /declares no "id"/.test(f)),
      'whitespace is not an id, for the same reason it is not a blocked_reason',
    );
  });

  test('a blocked item may stay blocked while a dependency is unfinished', () => {
    const { file } = makeTask({ status: 'blocked', dependencies: ['PLAY-007'] });
    const siblings = [['PLAY-007', { file: 'c.md', content: '', frontmatter: { status: 'blocked' } }]];
    assert.ok(
      inspectFile(file, siblings).some((f) => /unblock refused: dependency "PLAY-007"/.test(f)),
      'the unblock guard must report the unfinished dependency',
    );
  });

  test('a blocked item is clean once its dependencies are done', () => {
    const { file } = makeTask({ status: 'blocked', extra: 'blocked_reason: "waiting on API"', dependencies: ['PLAY-001'] });
    const siblings = [['PLAY-001', { file: 'a.md', content: '', frontmatter: { status: 'done' } }]];
    // Assert the positive shape: the guard emits nothing. Asserting the absence
    // of a specific string is unfalsifiable once that string is renamed.
    assert.deepEqual(inspectFile(file, siblings).filter((f) => f.startsWith('unblock refused')), []);
  });

  test('a dependency that does not exist blocks the unblock', () => {
    const { file } = makeTask({ status: 'blocked', extra: 'blocked_reason: "waiting"', dependencies: ['PLAY-999'] });
    const blockers = inspectFile(file).filter((f) => f.startsWith('unblock refused'));
    assert.equal(blockers.length, 1, 'a dangling dependency is neither done nor unlinked');
    assert.match(blockers[0], /does not exist in backlog\/tasks\//);
  });
});

describe('id collision enforcement (PLAY-015)', () => {
  // The detector in loadTasks is only half the protection. What matters is that
  // main() acts on it: without that wiring, an item certifies against a
  // fabricated dependency that a duplicate id declared as done.
  function sandboxWithImpostor() {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gate-impostor-'));
    fs.mkdirSync(path.join(dir, 'scripts'), { recursive: true });
    fs.mkdirSync(path.join(dir, 'backlog', 'tasks'), { recursive: true });
    fs.copyFileSync(GATE, path.join(dir, 'scripts', 'gate-qa.mjs'));
    fs.cpSync(path.join(ROOT, 'scripts', 'lib'), path.join(dir, 'scripts', 'lib'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'package.json'), '{"name":"repro","scripts":{}}');

    const real = makeTask({ id: 'PLAY-010', status: 'review' });
    const impostor = makeTask({ id: 'PLAY-010', status: 'done' });
    // The impostor must sort FIRST so it wins the loadTasks Map and shadows the
    // real task. `000-` sorts before `PLAY-`; `zz-` would not.
    fs.copyFileSync(impostor.file, path.join(dir, 'backlog', 'tasks', '000-impostor.md'));
    fs.copyFileSync(real.file, path.join(dir, 'backlog', 'tasks', 'PLAY-010.md'));

    const victim = makeTask({ id: 'PLAY-500', status: 'review', dependencies: ['PLAY-010'] });
    fs.copyFileSync(victim.file, path.join(dir, 'victim.md'));
    return dir;
  }

  function runGateIn(dir, args) {
    try {
      const stdout = execFileSync(process.execPath, [path.join(dir, 'scripts', 'gate-qa.mjs'), ...args], {
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'pipe'],
      });
      return { code: 0, stdout };
    } catch (err) {
      if (err.status === undefined) throw err;
      return { code: err.status, stdout: `${err.stdout || ''}${err.stderr || ''}` };
    }
  }

  test('a duplicate id in the backlog blocks certification', () => {
    const dir = sandboxWithImpostor();
    const { code, stdout } = runGateIn(dir, [path.join(dir, 'victim.md'), '--no-run']);
    assert.match(stdout, /declared by two files/, 'the collision must be reported, not silently resolved');
    assert.notEqual(code, 0, 'a forged dependency must not certify');
  });

  test('without the collision wiring the victim would certify', () => {
    // Control: proves the previous assertion is discriminating. Removing the
    // enforcement loop must flip this to a pass, otherwise the test above is
    // asserting something else.
    const dir = sandboxWithImpostor();
    const gatePath = path.join(dir, 'scripts', 'gate-qa.mjs');
    const src = fs.readFileSync(gatePath, 'utf8');
    const loop = /\n\s*for \(const collision of collisions\) \{\n\s*failures\.push\(`task id[^`]*`\);\n\s*\}/;
    const mutated = src.replace(loop, '');
    assert.notEqual(mutated, src, 'the collision-enforcement loop must exist to be removed');
    fs.writeFileSync(gatePath, mutated, 'utf8');

    const { code, stdout } = runGateIn(dir, [path.join(dir, 'victim.md'), '--no-run']);
    assert.match(stdout, /dependencies are valid|GATE PASSED/);
  });
});

describe('unblock command (PLAY-016 AC #4)', () => {
  // Every test here drives the real CLI. unblockMain is the entry point that
  // gives AC #4 its teeth, so exercising inspectTask alone leaves the shipped
  // path untested.
  function sandboxWith(backlog) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gate-unblock-'));
    fs.mkdirSync(path.join(dir, 'scripts'), { recursive: true });
    fs.mkdirSync(path.join(dir, 'backlog', 'tasks'), { recursive: true });
    fs.copyFileSync(GATE, path.join(dir, 'scripts', 'gate-qa.mjs'));
    fs.cpSync(path.join(ROOT, 'scripts', 'lib'), path.join(dir, 'scripts', 'lib'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'package.json'), '{"name":"repro","scripts":{}}');
    for (const [name, body] of Object.entries(backlog)) {
      fs.writeFileSync(path.join(dir, 'backlog', 'tasks', name), body);
    }
    return dir;
  }

  const task = (id, status, extra = '') =>
    `---\nid: ${id}\nstatus: ${status}\nblocked_reason: "waiting on the payments API"\n${extra}---\n<!-- AC:BEGIN -->\n- [x] #1 a\n<!-- AC:END -->\n`;

  function runUnblock(dir, name) {
    try {
      const stdout = execFileSync(
        process.execPath,
        [path.join(dir, 'scripts', 'gate-qa.mjs'), 'unblock', path.join(dir, 'backlog', 'tasks', name)],
        { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] },
      );
      return { code: 0, stdout };
    } catch (err) {
      if (err.status === undefined) throw err;
      return { code: err.status, stdout: `${err.stdout || ''}${err.stderr || ''}` };
    }
  }

  test('refuses the unblock while a dependency is unfinished', () => {
    const dir = sandboxWith({
      'DONE.md': task('PLAY-001', 'done'),
      'REVW.md': task('PLAY-010', 'review'),
      'ME.md': task('PLAY-500', 'blocked', 'dependencies:\n  - PLAY-010\n'),
    });
    const { code, stdout } = runUnblock(dir, 'ME.md');
    assert.equal(code, 1);
    assert.match(stdout, /UNBLOCK REFUSED/);
    assert.match(stdout, /PLAY-010/);
  });

  test('allows the unblock once the dependency is done', () => {
    const dir = sandboxWith({
      'DONE.md': task('PLAY-001', 'done'),
      'ME.md': task('PLAY-500', 'blocked', 'dependencies:\n  - PLAY-001\n'),
    });
    const { code, stdout } = runUnblock(dir, 'ME.md');
    assert.equal(code, 0);
    assert.match(stdout, /UNBLOCK ALLOWED/);
  });

  test('refuses the unblock when a dependency does not exist', () => {
    const dir = sandboxWith({ 'ME.md': task('PLAY-500', 'blocked', 'dependencies:\n  - PLAY-999\n') });
    const { code, stdout } = runUnblock(dir, 'ME.md');
    assert.equal(code, 1, 'a dangling dependency must not fail open');
    assert.match(stdout, /does not exist/);
  });

  test('does not apply the guard to an item that is not blocked', () => {
    const dir = sandboxWith({
      'REVW.md': task('PLAY-010', 'review'),
      'ME.md': task('PLAY-500', 'review', 'dependencies:\n  - PLAY-010\n'),
    });
    const { code, stdout } = runUnblock(dir, 'ME.md');
    assert.equal(code, 0);
    assert.match(stdout, /T_unblock does not apply/);
    assert.doesNotMatch(stdout, /UNBLOCK ALLOWED/);
  });

  test('refuses the unblock when the backlog declares a colliding id', () => {
    // An impostor that sorts first would otherwise shadow the real dependency
    // and let a genuinely blocked item through.
    const dir = sandboxWith({
      '000-impostor.md': task('PLAY-012', 'done'),
      'PLAY-012.md': task('PLAY-012', 'review'),
      'ME.md': task('PLAY-500', 'blocked', 'dependencies:\n  - PLAY-012\n'),
    });
    const { code, stdout } = runUnblock(dir, 'ME.md');
    assert.equal(code, 1, 'a forged dependency must not clear a block');
    assert.match(stdout, /declared by two files/);
  });

  test('exits 2 when no target is given', () => {
    const dir = sandboxWith({});
    try {
      execFileSync(process.execPath, [path.join(dir, 'scripts', 'gate-qa.mjs'), 'unblock'], {
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'pipe'],
      });
      assert.fail('expected a non-zero exit');
    } catch (err) {
      assert.equal(err.status, 2);
    }
  });

  test('the command reports a missing task instead of crashing', () => {
    const dir = sandboxWith({});
    try {
      execFileSync(
        process.execPath,
        [path.join(dir, 'scripts', 'gate-qa.mjs'), 'unblock', path.join(dir, 'nope.md')],
        { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] },
      );
      assert.fail('expected a non-zero exit');
    } catch (err) {
      assert.equal(err.status, 1);
      assert.match(`${err.stdout || ''}`, /no task found/);
    }
  });
  test('refuses to unblock while a dependency is unfinished', () => {
    const { file } = makeTask({ status: 'blocked', dependencies: ['PLAY-007'] });
    const siblings = [['PLAY-007', { file: 'c.md', content: '', frontmatter: { status: 'review' } }]];
    const failures = inspectFile(file, siblings);
    const blockers = failures.filter((f) => f.startsWith('unblock refused'));
    assert.equal(blockers.length, 1, 'the guard must be the thing that reports the blocker');
    assert.match(blockers[0], /must be "ready" or "done" or unlinked/);
  });

  test('allows the unblock once the dependency is done', () => {
    const { file } = makeTask({ status: 'blocked', extra: 'blocked_reason: "waiting"', dependencies: ['PLAY-001'] });
    const siblings = [['PLAY-001', { file: 'a.md', content: '', frontmatter: { status: 'done' } }]];
    const blockers = inspectFile(file, siblings).filter((f) => f.startsWith('unblock refused'));
    assert.deepEqual(blockers, []);
  });

  test('the guard is not reachable through certification, so it needs its own entry point', () => {
    // A blocked item always fails the T2 status check, so the unblock guard
    // alone cannot change a certification verdict. That is why `gate:unblock`
    // exists; this test documents why the guard is not dead code.
    const { file } = makeTask({ status: 'blocked', dependencies: ['PLAY-007'] });
    const siblings = [['PLAY-007', { file: 'c.md', content: '', frontmatter: { status: 'review' } }]];
    const failures = inspectFile(file, siblings);
    assert.ok(failures.some((f) => /only certifies items in "review"/.test(f)));
    assert.ok(
      failures.some((f) => f.startsWith('unblock refused')),
      'the guard must be reported alongside, as a distinct signal',
    );
  });
});

describe('frontmatter parser (PLAY-015 AC #1)', () => {
  test('returns null for a file with no frontmatter', () => {
    assert.equal(readFrontmatter('# Just a heading\n'), null);
  });

  test('returns null for unclosed frontmatter', () => {
    assert.equal(readFrontmatter('---\nid: PLAY-001\nstatus: draft\n'), null);
  });

  test('parses a scalar field', () => {
    assert.equal(readFrontmatter('---\nid: PLAY-001\nstatus: review\n---\n').status, 'review');
  });

  test('scalar keys are case-insensitive', () => {
    // YAML keys are case-insensitive; a capitalised Status must not become an
    // unknown field that silently leaves `status` undefined.
    assert.equal(readFrontmatter('---\nid: PLAY-001\nStatus: review\n---\n').status, 'review');
  });
});

describe('pyramid resolution', () => {
  test('steps without a script are marked unavailable, never assumed green', () => {
    const steps = resolvePyramid(ROOT);
    const build = steps.find((step) => step.id === 'build');
    assert.equal(build.available, false, 'this package defines no build script, so build must be skipped');
  });

  test('this repo does define the three runnable steps', () => {
    const steps = resolvePyramid(ROOT);
    for (const id of ['validate', 'test', 'audit:ux']) {
      assert.equal(steps.find((step) => step.id === id).available, true, `${id} should be available`);
    }
  });

  test('resolves typecheck as a fallback when validate is absent in a consumer project', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gate-fallback-'));
    fs.writeFileSync(path.join(dir, 'package.json'), JSON.stringify({ scripts: { typecheck: 'tsc --noEmit' } }));
    const validateStep = resolvePyramid(dir).find((step) => step.id === 'validate');
    assert.equal(validateStep.available, true);
    assert.equal(validateStep.script, 'typecheck');
  });

  test('pyramid step runner enforces DEFAULT_STEP_TIMEOUT_MS of 2 minutes', () => {
    assert.equal(DEFAULT_STEP_TIMEOUT_MS, 120000);
  });

  test('pyramid step runner aborts on timeout with anti-hanging message', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gate-timeout-'));
    fs.writeFileSync(
      path.join(dir, 'package.json'),
      JSON.stringify({
        scripts: {
          hang: 'node -e "setTimeout(() => {}, 5000)"',
        },
      }),
    );
    const step = { script: 'hang', available: true };
    const outcome = runPyramidStep(step, dir, { timeout: 150 });
    assert.equal(outcome.state, 'failed');
    assert.match(outcome.detail, /anti-hanging guardrail/i);
  });
});

describe('step timeout resolution (PLAY-093)', () => {
  test('falls back to DEFAULT_STEP_TIMEOUT_MS when no flag, env, or config is present', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'timeout-default-'));
    fs.writeFileSync(path.join(dir, 'package.json'), JSON.stringify({ name: 'tmp', scripts: {} }));
    assert.equal(resolveStepTimeoutMs([], dir, {}), DEFAULT_STEP_TIMEOUT_MS);
  });

  test('reads package.json playbook.timeout when .playbookrc.json is absent', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'timeout-pkg-'));
    fs.writeFileSync(path.join(dir, 'package.json'), JSON.stringify({ name: 'tmp', playbook: { timeout: 180 } }));
    assert.equal(resolveStepTimeoutMs([], dir, {}), 180000);
  });

  test('enforces precedence: CLI --timeout > PLAYBOOK_TIMEOUT > .playbookrc.json > package.json', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'timeout-prec-'));
    fs.writeFileSync(path.join(dir, 'package.json'), JSON.stringify({ name: 'tmp', playbook: { timeout: 180 } }));
    fs.writeFileSync(path.join(dir, '.playbookrc.json'), JSON.stringify({ timeout: 240 }));

    assert.equal(resolveStepTimeoutMs([], dir, {}), 240000);
    assert.equal(resolveStepTimeoutMs([], dir, { PLAYBOOK_TIMEOUT: '270' }), 270000);
    assert.equal(resolveStepTimeoutMs(['--timeout', '300'], dir, { PLAYBOOK_TIMEOUT: '270' }), 300000);
    assert.equal(resolveStepTimeoutMs(['--timeout=360'], dir, { PLAYBOOK_TIMEOUT: '270' }), 360000);
  });

  test('fails fast on invalid timeout values across CLI, env, and config', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'timeout-invalid-'));
    fs.writeFileSync(path.join(dir, 'package.json'), JSON.stringify({ name: 'tmp' }));

    assert.throws(() => resolveStepTimeoutMs(['--timeout', '0'], dir, {}), /Invalid --timeout value/);
    assert.throws(() => resolveStepTimeoutMs(['--timeout', '-5'], dir, {}), /Invalid --timeout value/);
    assert.throws(() => resolveStepTimeoutMs(['--timeout', 'abc'], dir, {}), /Invalid --timeout value/);
    assert.throws(() => resolveStepTimeoutMs(['--timeout'], dir, {}), /missing value/);
    assert.throws(() => resolveStepTimeoutMs(['--timeout='], dir, {}), /missing value/);
    assert.throws(() => resolveStepTimeoutMs([], dir, { PLAYBOOK_TIMEOUT: '0' }), /Invalid PLAYBOOK_TIMEOUT value/);
    assert.throws(() => resolveStepTimeoutMs([], dir, { PLAYBOOK_TIMEOUT: 'NaN' }), /Invalid PLAYBOOK_TIMEOUT value/);

    fs.writeFileSync(path.join(dir, '.playbookrc.json'), JSON.stringify({ timeout: 0 }));
    assert.throws(() => resolveStepTimeoutMs([], dir, {}), /Invalid "timeout" in \.playbookrc\.json/);

    fs.writeFileSync(path.join(dir, '.playbookrc.json'), JSON.stringify({ timeout: '300' }));
    assert.throws(() => resolveStepTimeoutMs([], dir, {}), /Invalid "timeout" in \.playbookrc\.json/);

    fs.writeFileSync(path.join(dir, '.playbookrc.json'), '{bad json');
    assert.throws(() => resolveStepTimeoutMs([], dir, {}), /Invalid \.playbookrc\.json/);

    fs.rmSync(path.join(dir, '.playbookrc.json'));
    fs.writeFileSync(path.join(dir, 'package.json'), JSON.stringify({ name: 'tmp', playbook: { timeout: -1 } }));
    assert.throws(() => resolveStepTimeoutMs([], dir, {}), /Invalid "playbook\.timeout" in package\.json/);
  });

  test('gate-qa --diff and gate-review-items fail fast with exit code 2 on invalid timeout', () => {
    const diffRes = runGate(['--diff', '--no-run', '--timeout', '0']);
    assert.equal(diffRes.code, 2);
    assert.match(diffRes.stdout, /Invalid --timeout value/);

    const reviewScript = path.join(ROOT, 'scripts', 'gate-review-items.mjs');
    let reviewCode = 0;
    let reviewErr = '';
    try {
      execFileSync(process.execPath, [reviewScript, '--timeout', 'abc'], { cwd: ROOT, encoding: 'utf8', stdio: 'pipe' });
    } catch (err) {
      reviewCode = err.status;
      reviewErr = `${err.stdout || ''}${err.stderr || ''}`;
    }
    assert.equal(reviewCode, 2);
    assert.match(reviewErr, /Invalid --timeout value/);
  });
});

describe('gate cli', () => {
  test('exits 2 for a complete task in inspection-only mode', () => {
    const { file } = makeTask();
    const { code, stdout } = runGate([file, '--no-run']);
    assert.equal(code, 2);
    assert.match(stdout, /TASK INSPECTION PASSED/);
  });

  test('exits 1 when an acceptance criterion is unchecked', () => {
    const { file } = makeTask({ acs: ['- [x] #1 ok', '- [ ] #2 open'] });
    const { code, stdout } = runGate([file, '--no-run']);
    assert.equal(code, 1);
    assert.match(stdout, /GATE FAILED/);
    assert.match(stdout, /has no effect/);
  });

  test('exits 1 when the task file does not exist', () => {
    const { code, stdout } = runGate(['PLAY-NOPE', '--no-run']);
    assert.equal(code, 1);
    assert.match(stdout, /no task found/);
  });

  test('exits 2 when no target is given', () => {
    const { code, stdout } = runGate(['--no-run']);
    assert.equal(code, 2);
    assert.match(stdout, /usage:/);
  });

  test('a pyramid where nothing ran fails instead of passing', () => {
    // Replica whose package.json defines none of the four verification scripts.
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gate-norun-'));
    fs.mkdirSync(path.join(dir, 'scripts'), { recursive: true });
    fs.copyFileSync(GATE, path.join(dir, 'scripts', 'gate-qa.mjs'));
    fs.cpSync(path.join(ROOT, 'scripts', 'lib'), path.join(dir, 'scripts', 'lib'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'package.json'), '{"name":"repro","scripts":{}}');

    const { file } = makeTask({ id: 'QA-TMP-001' });
    let result;
    try {
      const stdout = execFileSync(process.execPath, [path.join(dir, 'scripts', 'gate-qa.mjs'), file], {
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'pipe'],
      });
      result = { code: 0, stdout };
    } catch (err) {
      if (err.status === undefined) throw err;
      result = { code: err.status, stdout: `${err.stdout || ''}${err.stderr || ''}` };
    }

    assert.match(result.stdout, /SKIPPED/, 'the runner must report unavailable steps');
    assert.notEqual(result.code, 0, 'zero executed steps must not certify an item');
  });

  test('inspection-only mode never certifies', () => {
    const { file } = makeTask();
    const { code, stdout } = runGate([file, '--no-run']);
    assert.equal(code, 2, 'inspection-only must exit 2, never 0');
    assert.match(stdout, /NOT a certification/);
    assert.doesNotMatch(stdout, /may be promoted/);
  });
});

describe('dismissed invariant', () => {
  test('rejects status dismissed without a dismissed_reason', () => {
    const { file } = makeTask({ status: 'dismissed' });
    assert.ok(
      inspectFile(file).some((f) => /dismissed_reason is missing or empty/.test(f)),
      'a dismissal without a reason is indistinguishable from an item someone forgot about',
    );
  });

  test('rejects a whitespace-only dismissed_reason', () => {
    const { file } = makeTask({ status: 'dismissed', extra: 'dismissed_reason: "   "' });
    assert.ok(inspectFile(file).some((f) => /dismissed_reason is missing or empty/.test(f)));
  });

  test('accepts status dismissed with a reason', () => {
    const { file } = makeTask({ status: 'dismissed', extra: 'dismissed_reason: "la premisa era falsa"' });
    assert.ok(inspectFile(file).every((f) => !/dismissed_reason/.test(f)));
  });

  test('rejects a dismissed_reason on an item that is not dismissed', () => {
    const { file } = makeTask({ status: 'review', extra: 'dismissed_reason: "stale field"' });
    assert.match(inspectFile(file)[0], /dismissed_reason is set but status is not "dismissed"/);
  });
});

describe('blocking steps (PLAY-015 AC #1)', () => {
  function sandboxWithScripts(scripts) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gate-block-'));
    fs.mkdirSync(path.join(dir, 'scripts'), { recursive: true });
    fs.mkdirSync(path.join(dir, 'backlog', 'tasks'), { recursive: true });
    fs.copyFileSync(GATE, path.join(dir, 'scripts', 'gate-qa.mjs'));
    fs.cpSync(path.join(ROOT, 'scripts', 'lib'), path.join(dir, 'scripts', 'lib'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'package.json'), JSON.stringify({ name: 'repro', scripts }));
    fs.writeFileSync(
      path.join(dir, 'backlog', 'tasks', 'T.md'),
      '---\nid: QA-TMP-1\nstatus: review\ndependencies: []\n---\n<!-- AC:BEGIN -->\n- [x] #1 a\n<!-- AC:END -->\n',
    );
    return dir;
  }

  function runFull(dir) {
    try {
      const stdout = execFileSync(
        process.execPath,
        [path.join(dir, 'scripts', 'gate-qa.mjs'), path.join(dir, 'backlog', 'tasks', 'T.md')],
        { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] },
      );
      return { code: 0, stdout };
    } catch (err) {
      if (err.status === undefined) throw err;
      return { code: err.status, stdout: `${err.stdout || ''}${err.stderr || ''}` };
    }
  }

  test('a blocking step with no script fails the gate instead of being skipped', () => {
    // The defect this closes: a pyramid where only `validate` ran certified with
    // exit 0 while every other declared-blocking step was SKIPPED.
    const dir = sandboxWithScripts({ validate: 'node -e "process.exit(0)"' });
    const { code, stdout } = runFull(dir);
    assert.notEqual(code, 0, 'certifying on steps that never ran is the failure this gate exists to prevent');
    assert.match(stdout, /blocking step has no "test" script/);
    assert.match(stdout, /blocking step has no "gate:review" script/);
    assert.match(stdout, /blocking step has no "audit:ux:strict" script/);
  });

  test('an optional step with no script is skipped and does not block', () => {
    // `build` is declared optional with its reason inline: this package ships
    // documentation and a Node CLI, there is no bundle to build.
    const dir = sandboxWithScripts({
      validate: 'node -e "process.exit(0)"',
      test: 'node -e "process.exit(0)"',
      'gate:review': 'node -e "process.exit(0)"',
      'audit:ux:strict': 'node -e "process.exit(0)"',
    });
    const { code, stdout } = runFull(dir);
    assert.equal(code, 0, 'every blocking step ran');
    assert.match(stdout, /Production build: SKIPPED \(not applicable/);
  });
});

describe('real backlog', () => {
  test('every task on disk parses and exposes an id', () => {
    const { tasks } = loadTasks();
    assert.ok(tasks.size >= 12, `expected the full backlog, found ${tasks.size}`);
  });

  test('no two files declare the same task id', () => {
    // Deduping a Map's keys can never fail: assert the collision detector
    // directly against a purpose-built directory instead.
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gate-dupid-'));
    const dup = makeTask({ id: 'PLAY-900', status: 'done' });
    fs.copyFileSync(dup.file, path.join(dir, 'PLAY-900.md'));
    fs.copyFileSync(dup.file, path.join(dir, 'zz-impostor.md'));

    const { collisions } = loadTasks(dir);
    assert.equal(collisions.length, 1, 'a duplicate id must be detected');
    assert.equal(collisions[0].id, 'PLAY-900');
    assert.ok(collisions[0].files.includes('zz-impostor.md'));
  });

  test('the shipped backlog has no id collisions', () => {
    assert.deepEqual(loadTasks().collisions, []);
  });

  test('every task in review has all its criteria checked', () => {
    const { tasks } = loadTasks();
    for (const [id, task] of tasks) {
      if (task.frontmatter.status !== 'review') continue;
      assert.deepEqual(inspectTask(task, tasks), [], `${id} is in review but is not gate-ready`);
    }
  });
});

describe('mechanical state transitions (T0, T1, T2, T_unblock)', () => {
  test('rejects an invalid priority value in inspectTask', () => {
    const { file } = makeTask();
    fs.writeFileSync(file, fs.readFileSync(file, 'utf8').replace('priority: high', 'priority: urgent'));
    const failures = inspectFile(file);
    assert.ok(failures.some((f) => /invalid priority "urgent"/.test(f)));
  });

  test('mutateTaskFrontmatter updates status, removes keys, and sets new keys', () => {
    const raw = '---\nid: PLAY-900\nstatus: blocked\nblocked_reason: "waiting"\n---\nBody\n';
    const next = mutateTaskFrontmatter(raw, {
      status: 'doing',
      remove: ['blocked_reason'],
      set: { claimed_by: 'antigravity:test-1' },
    });
    const fm = readFrontmatter(next);
    assert.equal(fm.status, 'doing');
    assert.equal(fm.blocked_reason, undefined);
    assert.equal(fm.claimed_by, 'antigravity:test-1');
  });

  test('start (T0) moves a draft task to doing on disk and sets claimed_by', () => {
    const { file } = makeTask({ status: 'draft' });
    const { code, stdout } = runGate(['start', file, '--by', 'antigravity:dev-1']);
    assert.equal(code, 0);
    assert.match(stdout, /START ALLOWED/);
    const fm = readFrontmatter(fs.readFileSync(file, 'utf8'));
    assert.equal(fm.status, 'doing');
    assert.equal(fm.claimed_by, 'antigravity:dev-1');
  });

  test('submit (T1) moves a doing task with checked ACs to review on disk', () => {
    const { file } = makeTask({ status: 'doing', acs: ['- [x] #1 done', '- [x] #2 done'] });
    const { code, stdout } = runGate(['submit', file]);
    assert.equal(code, 0);
    assert.match(stdout, /SUBMIT ALLOWED/);
    const fm = readFrontmatter(fs.readFileSync(file, 'utf8'));
    assert.equal(fm.status, 'review');
  });

  test('submit (T1) refuses to move a doing task when an AC is unchecked', () => {
    const { file } = makeTask({ status: 'doing', acs: ['- [x] #1 done', '- [ ] #2 open'] });
    const { code, stdout } = runGate(['submit', file]);
    assert.equal(code, 1);
    assert.match(stdout, /SUBMIT REFUSED/);
    const fm = readFrontmatter(fs.readFileSync(file, 'utf8'));
    assert.equal(fm.status, 'doing');
  });

  test('submit (T1) refuses promotion when modified file exceeds 1000 LOC limit (PLAY-066)', () => {
    const { file, dir } = makeTask({ status: 'doing', acs: ['- [x] #1 done'] });
    fs.mkdirSync(path.join(dir, 'src'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'src', 'Giant.js'), 'const a = 1;\n'.repeat(1050), 'utf8');
    const { code, stdout } = runGate(['submit', file, '--strict']);
    assert.equal(code, 1);
    assert.match(stdout, /SUBMIT REFUSED/);
    assert.match(stdout, /exceeding the 1000-line hard ceiling/);
  });

  test('submit (T1) allows bypass with --force on LOC violation', () => {
    const { file, dir } = makeTask({ status: 'doing', acs: ['- [x] #1 done'] });
    fs.mkdirSync(path.join(dir, 'src'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'src', 'Giant.js'), 'const a = 1;\n'.repeat(1050), 'utf8');
    const { code, stdout } = runGate(['submit', file, '--strict', '--force']);
    assert.equal(code, 0);
    assert.match(stdout, /SUBMIT ALLOWED/);
    assert.match(stdout, /Structural health bypassed/);
  });

  test('unblock (T_unblock) mutates status to doing and removes blocked_reason on disk', () => {
    const { file } = makeTask({ status: 'blocked', extra: 'blocked_reason: "waiting on API"' });
    const { code, stdout } = runGate(['unblock', file]);
    assert.equal(code, 0);
    assert.match(stdout, /UNBLOCK ALLOWED/);
    const fm = readFrontmatter(fs.readFileSync(file, 'utf8'));
    assert.equal(fm.status, 'doing');
    assert.equal(fm.blocked_reason, undefined);
  });

  test('full gate certification (T2) mutates status to ready on disk', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gate-promote-'));
    fs.mkdirSync(path.join(dir, 'scripts'), { recursive: true });
    fs.mkdirSync(path.join(dir, 'backlog', 'tasks'), { recursive: true });
    fs.copyFileSync(GATE, path.join(dir, 'scripts', 'gate-qa.mjs'));
    fs.cpSync(path.join(ROOT, 'scripts', 'lib'), path.join(dir, 'scripts', 'lib'), { recursive: true });
    fs.writeFileSync(
      path.join(dir, 'package.json'),
      JSON.stringify({
        name: 'repro',
        scripts: {
          validate: 'node -e "process.exit(0)"',
          test: 'node -e "process.exit(0)"',
          'gate:review': 'node -e "process.exit(0)"',
          'audit:ux:strict': 'node -e "process.exit(0)"',
        },
      }),
    );
    const taskFile = path.join(dir, 'backlog', 'tasks', 'T.md');
    fs.writeFileSync(
      taskFile,
      '---\nid: QA-TMP-2\nstatus: review\ndependencies: []\npriority: high\n---\n<!-- AC:BEGIN -->\n- [x] #1 a\n<!-- AC:END -->\n',
    );

    const stdout = execFileSync(process.execPath, [path.join(dir, 'scripts', 'gate-qa.mjs'), taskFile], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    assert.match(stdout, /GATE PASSED/);
    assert.equal(readFrontmatter(fs.readFileSync(taskFile, 'utf8')).status, 'ready');
  });

  test('blocks self-certification when certifying actor matches claimed_by (exit 1)', () => {
    const { file } = makeTask({
      status: 'review',
      extra: 'claimed_by: "antigravity:dev-thread-1"',
      acs: ['- [x] #1 done', '- [x] #2 done'],
    });
    const { code, stdout } = runGate([file, '--no-run', '--by', 'antigravity:dev-thread-1']);
    assert.equal(code, 1, 'self-certification must fail with exit code 1');
    assert.match(stdout, /anti-self-certification/);
    assert.equal(readFrontmatter(fs.readFileSync(file, 'utf8')).status, 'review');
  });

  test('allows certification when certifying actor is an independent QA subagent or peer', () => {
    const { file } = makeTask({
      status: 'review',
      extra: 'claimed_by: "antigravity:dev-thread-1"',
      acs: ['- [x] #1 done', '- [x] #2 done'],
    });
    const { code, stdout } = runGate([file, '--no-run', '--by', 'antigravity:qa-auditor-clean']);
    assert.equal(code, 2, 'independent QA subagent passes task inspection');
    assert.match(stdout, /TASK INSPECTION PASSED/);
  });

  test('resolveActor parses --by=<val> and --as=<val> and enforces anti-self-certification (PLAY-102)', () => {
    assert.equal(resolveActor(['PLAY-1', '--by=qa:1'], {}), 'qa:1');
    assert.equal(resolveActor(['PLAY-1', '--as=qa:2'], {}), 'qa:2');
    assert.equal(resolveActor(['PLAY-1', '--by', 'qa:3'], {}), 'qa:3');
    assert.equal(resolveActor(['PLAY-1', '--as', 'qa:4'], {}), 'qa:4');

    const { file } = makeTask({
      status: 'review',
      extra: 'claimed_by: "antigravity:dev-eq"',
      acs: ['- [x] #1 done'],
    });
    const { code, stdout } = runGate([file, '--no-run', '--by=antigravity:dev-eq']);
    assert.equal(code, 1, 'self-certification via --by= must fail with exit code 1');
    assert.match(stdout, /anti-self-certification/);
  });

  describe('consolidated backlog auto-regeneration on state transitions (PLAY-040)', () => {
    test('syncConsolidatedBacklog triggers backlog:sync script when BACKLOG.md exists (AC #1)', () => {
      const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'backlog-sync-'));
      const backlogFile = path.join(dir, 'BACKLOG.md');
      fs.writeFileSync(backlogFile, 'OLD_BACKLOG', 'utf8');
      fs.writeFileSync(
        path.join(dir, 'package.json'),
        JSON.stringify({
          name: 'consumer',
          scripts: {
            'backlog:sync': 'node -e "require(\'fs\').writeFileSync(\'BACKLOG.md\', \'SYNCED_BACKLOG\')"',
          },
        }),
      );

      syncConsolidatedBacklog(dir);
      assert.equal(fs.readFileSync(backlogFile, 'utf8'), 'SYNCED_BACKLOG');
    });

    test('syncConsolidatedBacklog silently skips when BACKLOG.md does not exist (AC #4)', () => {
      const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'no-backlog-'));
      fs.writeFileSync(
        path.join(dir, 'package.json'),
        JSON.stringify({
          name: 'consumer-without-backlog',
          scripts: {
            'backlog:sync': 'node -e "process.exit(1)"',
          },
        }),
      );

      assert.doesNotThrow(() => syncConsolidatedBacklog(dir));
      assert.equal(fs.existsSync(path.join(dir, 'BACKLOG.md')), false);
    });

    test('gate transitions (submit T1 and gate:qa T2) regenerate BACKLOG.md on pass, never on fail (AC #1 & #2)', () => {
      const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gate-sync-e2e-'));
      fs.mkdirSync(path.join(dir, 'scripts'), { recursive: true });
      fs.mkdirSync(path.join(dir, 'backlog', 'tasks'), { recursive: true });
      fs.copyFileSync(GATE, path.join(dir, 'scripts', 'gate-qa.mjs'));
      fs.cpSync(path.join(ROOT, 'scripts', 'lib'), path.join(dir, 'scripts', 'lib'), { recursive: true });

      const backlogPath = path.join(dir, 'BACKLOG.md');
      fs.writeFileSync(backlogPath, 'INITIAL_CONSOLIDATED', 'utf8');
      fs.writeFileSync(
        path.join(dir, 'package.json'),
        JSON.stringify({
          name: 'consumer-project',
          scripts: {
            validate: 'node -e "process.exit(0)"',
            test: 'node -e "process.exit(0)"',
            'gate:review': 'node -e "process.exit(0)"',
            'audit:ux:strict': 'node -e "process.exit(0)"',
            'backlog:sync': 'node -e "require(\'fs\').writeFileSync(\'BACKLOG.md\', \'UPDATED_BY_SYNC\')"',
          },
        }),
      );

      // 1. Submit T1: doing -> review
      const taskFile = path.join(dir, 'backlog', 'tasks', 'DEV-100.md');
      fs.writeFileSync(
        taskFile,
        '---\nid: DEV-100\nstatus: doing\ndependencies: []\npriority: high\n---\n<!-- AC:BEGIN -->\n- [x] #1 Done\n<!-- AC:END -->\n',
      );

      execFileSync(process.execPath, [path.join(dir, 'scripts', 'gate-qa.mjs'), 'submit', taskFile], {
        cwd: dir,
        encoding: 'utf8',
      });
      assert.equal(readFrontmatter(fs.readFileSync(taskFile, 'utf8')).status, 'review');
      assert.equal(fs.readFileSync(backlogPath, 'utf8'), 'UPDATED_BY_SYNC');

      // 2. Gate certification T2: review -> ready
      fs.writeFileSync(backlogPath, 'STALE_AGAIN', 'utf8');
      execFileSync(process.execPath, [path.join(dir, 'scripts', 'gate-qa.mjs'), taskFile, '--by', 'qa:peer'], {
        cwd: dir,
        encoding: 'utf8',
      });
      assert.equal(readFrontmatter(fs.readFileSync(taskFile, 'utf8')).status, 'ready');
      assert.equal(fs.readFileSync(backlogPath, 'utf8'), 'UPDATED_BY_SYNC');

      // 3. Rejected gate never mutates BACKLOG.md (AC #2)
      fs.writeFileSync(backlogPath, 'UNTOUCHED', 'utf8');
      const failTask = path.join(dir, 'backlog', 'tasks', 'DEV-101.md');
      fs.writeFileSync(
        failTask,
        '---\nid: DEV-101\nstatus: review\ndependencies: []\npriority: high\n---\n<!-- AC:BEGIN -->\n- [ ] #1 Unchecked\n<!-- AC:END -->\n',
      );

      let failed = false;
      try {
        execFileSync(process.execPath, [path.join(dir, 'scripts', 'gate-qa.mjs'), failTask], {
          cwd: dir,
          encoding: 'utf8',
        });
      } catch {
        failed = true;
      }
      assert.equal(failed, true, 'gate must fail on unchecked AC');
      assert.equal(fs.readFileSync(backlogPath, 'utf8'), 'UNTOUCHED', 'failed gate must never touch BACKLOG.md');
    });
  });

  describe('anti-slop diff inspection', () => {
    test('isTestOrFixturePath identifies test and fixture files', () => {
      assert.equal(isTestOrFixturePath('src/utils.ts'), false);
      assert.equal(isTestOrFixturePath('src/components/Modal.tsx'), false);
      assert.equal(isTestOrFixturePath('tests/unit.test.mjs'), true);
      assert.equal(isTestOrFixturePath('src/__tests__/app.spec.ts'), true);
      assert.equal(isTestOrFixturePath('fixtures/data.json'), true);
    });

    test('detects as unknown as and as any as in production files', () => {
      const mockDiff = [
        'diff --git a/src/service.ts b/src/service.ts',
        '--- a/src/service.ts',
        '+++ b/src/service.ts',
        '@@ -10,3 +10,4 @@',
        '+const data = response as unknown as UserData;',
        '+const payload = raw as any as Target;',
      ].join('\n');

      const failures = inspectDiffText(mockDiff);
      assert.equal(failures.length, 2);
      assert.match(failures[0], /as unknown as/);
      assert.match(failures[1], /as any as/);
    });

    test('detects type evasions in file paths containing spaces (PLAY-102)', () => {
      const spaceDiff = [
        'diff --git a/src/my component.ts b/src/my component.ts',
        '--- a/src/my component.ts',
        '+++ b/src/my component.ts',
        '@@ -1,1 +1,2 @@',
        '+const data = raw as unknown as MyComponentProps;',
      ].join('\n');

      const failures = inspectDiffText(spaceDiff);
      assert.equal(failures.length, 1);
      assert.match(failures[0], /detected in src\/my component\.ts\./);

      const headerOnlyDiff = [
        'diff --git a/src/my component.ts b/src/my component.ts',
        '@@ -1,1 +1,2 @@',
        '+const data = raw as unknown as MyComponentProps;',
      ].join('\n');
      const headerOnlyFailures = inspectDiffText(headerOnlyDiff);
      assert.equal(headerOnlyFailures.length, 1);
      assert.match(headerOnlyFailures[0], /detected in src\/my component\.ts\./);
    });

    test('ignores type evasions in test and fixture files', () => {
      const testDiff = [
        'diff --git a/tests/service.test.ts b/tests/service.test.ts',
        '--- a/tests/service.test.ts',
        '+++ b/tests/service.test.ts',
        '@@ -5,3 +5,4 @@',
        '+const fake = {} as unknown as User;',
        '+const mock = {} as any as Config;',
      ].join('\n');

      const failures = inspectDiffText(testDiff);
      assert.deepEqual(failures, []);
    });

    test('inspectTask integrates anti-slop failures when diffText is provided', () => {
      const { file } = makeTask();
      const content = fs.readFileSync(file, 'utf8');
      const badDiff = [
        'diff --git a/src/client.ts b/src/client.ts',
        '--- a/src/client.ts',
        '+++ b/src/client.ts',
        '@@ -1,2 +1,3 @@',
        '+const evasive = val as unknown as Type;',
      ].join('\n');

      const failures = inspectTask({ content, frontmatter: readFrontmatter(content) }, new Map(), {
        diffText: badDiff,
      });
      assert.equal(failures.length, 1);
      assert.match(failures[0], /anti-slop: type evasion "as unknown as" detected in src\/client\.ts/);
    });
  });

  describe('file budget and modularity in pyramid', () => {
    test('resolvePyramid includes loc step', () => {
      const steps = resolvePyramid(ROOT);
      const locStep = steps.find((s) => s.id === 'loc');
      assert.ok(locStep, 'loc step must be present in pyramid');
      assert.equal(locStep.blocking, false, 'loc step must be advisory (non-blocking) by default');
      assert.equal(locStep.optional, true);
    });

    test('resolvePyramid configures loc step as blocking when strict is specified', () => {
      const steps = resolvePyramid(ROOT, { strict: true });
      const locStep = steps.find((s) => s.id === 'loc');
      assert.ok(locStep);
      assert.equal(locStep.blocking, true, 'loc step must be blocking when strict is enabled');
      assert.equal(locStep.script, 'check:loc:strict');
    });

    test('autonomous runner executes check-loc and passes for clean repo', () => {
      const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gate-loc-'));
      fs.writeFileSync(path.join(dir, 'package.json'), JSON.stringify({ name: 'consumer' }));
      const steps = resolvePyramid(dir, { autonomous: true });
      const locStep = steps.find((s) => s.id === 'loc');
      assert.ok(locStep);
      assert.equal(typeof locStep.runner, 'function');
      const outcome = locStep.runner(ROOT);
      assert.equal(outcome.state, 'passed');
    });
  });

  describe('Scoped historical duplicate IDs vs active blockers (PLAY-073)', () => {
    function setupRepo(files = {}, sprints = null) {
      const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gate-scoped-dup-'));
      fs.mkdirSync(path.join(dir, 'scripts'), { recursive: true });
      fs.mkdirSync(path.join(dir, 'backlog', 'tasks'), { recursive: true });
      fs.copyFileSync(GATE, path.join(dir, 'scripts', 'gate-qa.mjs'));
      fs.cpSync(path.join(ROOT, 'scripts', 'lib'), path.join(dir, 'scripts', 'lib'), { recursive: true });
      fs.writeFileSync(path.join(dir, 'package.json'), '{"name":"scoped-dup","scripts":{}}');
      if (sprints) {
        fs.writeFileSync(path.join(dir, 'backlog', 'sprints.json'), JSON.stringify(sprints, null, 2));
      }
      for (const [rel, spec] of Object.entries(files)) {
        const full = path.join(dir, 'backlog', 'tasks', rel);
        if (typeof spec === 'string') {
          fs.writeFileSync(full, spec, 'utf8');
        } else {
          fs.copyFileSync(spec.file, full);
        }
      }
      return dir;
    }

    function runGateCli(dir, args) {
      try {
        const stdout = execFileSync(process.execPath, [path.join(dir, 'scripts', 'gate-qa.mjs'), ...args], {
          cwd: dir,
          encoding: 'utf8',
          stdio: ['ignore', 'pipe', 'pipe'],
        });
        return { code: 0, stdout };
      } catch (err) {
        return { code: err.status, stdout: `${err.stdout || ''}${err.stderr || ''}` };
      }
    }

    test('historical done/dismissed duplicates outside active scope emit warnings without blocking new tasks', () => {
      const dir = setupRepo({
        'OLD-001 - First.md': makeTask({ id: 'OLD-001', status: 'done' }),
        'OLD-001 - Second.md': makeTask({ id: 'OLD-001', status: 'dismissed' }),
        'DEV-900 - Valid review.md': makeTask({ id: 'DEV-900', status: 'review' }),
        'DEV-901 - Valid draft.md': makeTask({ id: 'DEV-901', status: 'draft' }),
      });
      try {
        const mainRes = runGateCli(dir, ['DEV-900', '--no-run']);
        assert.equal(mainRes.code, 2, `Expected exit 2 (clean inspection-only), got ${mainRes.code}: ${mainRes.stdout}`);
        assert.match(mainRes.stdout, /historical duplicate task id "OLD-001"/);
        assert.match(mainRes.stdout, /acceptance criteria complete/);
      } finally {
        fs.rmSync(dir, { recursive: true, force: true });
      }
    });

    test('start and submit ignore unrelated historical done duplicates unless --strict is passed', () => {
      const dir = setupRepo({
        'OLD-001 - First.md': makeTask({ id: 'OLD-001', status: 'done' }),
        'OLD-001 - Second.md': makeTask({ id: 'OLD-001', status: 'done' }),
        'DEV-901 - Valid draft.md': makeTask({ id: 'DEV-901', status: 'draft' }),
      });
      try {
        const strictStart = runGateCli(dir, ['start', 'DEV-901', '--by', 'antigravity:dev', '--strict']);
        assert.equal(strictStart.code, 1);
        assert.match(strictStart.stdout, /declared by two files/);

        const okStart = runGateCli(dir, ['start', 'DEV-901', '--by', 'antigravity:dev']);
        assert.equal(okStart.code, 0, okStart.stdout);
        assert.match(okStart.stdout, /historical duplicate task id "OLD-001"/);

        const okSubmit = runGateCli(dir, ['submit', 'DEV-901', '--by', 'antigravity:dev']);
        assert.equal(okSubmit.code, 0, okSubmit.stdout);
        assert.match(okSubmit.stdout, /historical duplicate task id "OLD-001"/);
      } finally {
        fs.rmSync(dir, { recursive: true, force: true });
      }
    });

    test('duplicate ID blocks if active status, active sprint, or transitive dependency is affected', () => {
      const dirDep = setupRepo({
        'DEV-001 - Leaf A.md': makeTask({ id: 'DEV-001', status: 'done' }),
        'DEV-001 - Leaf B.md': makeTask({ id: 'DEV-001', status: 'done' }),
        'DEV-002 - Mid.md': makeTask({ id: 'DEV-002', status: 'done', dependencies: ['DEV-001'] }),
        'DEV-003 - Top.md': makeTask({ id: 'DEV-003', status: 'review', dependencies: ['DEV-002'] }),
      });
      try {
        const res = runGateCli(dirDep, ['DEV-003', '--no-run']);
        assert.equal(res.code, 1);
        assert.match(res.stdout, /task id "DEV-001" is declared by two files/);
      } finally {
        fs.rmSync(dirDep, { recursive: true, force: true });
      }

      const dirSprint = setupRepo(
        {
          'DEV-010 - One.md': makeTask({ id: 'DEV-010', status: 'done', extra: 'sprint_id: SPRINT-01' }),
          'DEV-010 - Two.md': makeTask({ id: 'DEV-010', status: 'done', extra: 'sprint_id: SPRINT-01' }),
          'DEV-020 - Current.md': makeTask({ id: 'DEV-020', status: 'review' }),
        },
        [{ id: 'SPRINT-01', status: 'active' }],
      );
      try {
        const res = runGateCli(dirSprint, ['DEV-020', '--no-run']);
        assert.equal(res.code, 1);
        assert.match(res.stdout, /task id "DEV-010" is declared by two files/);
      } finally {
        fs.rmSync(dirSprint, { recursive: true, force: true });
      }

      const dirActiveStatus = setupRepo({
        'DEV-030 - One.md': makeTask({ id: 'DEV-030', status: 'done' }),
        'DEV-030 - Two.md': makeTask({ id: 'DEV-030', status: 'doing' }),
        'DEV-040 - Other.md': makeTask({ id: 'DEV-040', status: 'review' }),
      });
      try {
        const res = runGateCli(dirActiveStatus, ['DEV-040', '--no-run']);
        assert.equal(res.code, 1);
        assert.match(res.stdout, /task id "DEV-030" is declared by two files/);
      } finally {
        fs.rmSync(dirActiveStatus, { recursive: true, force: true });
      }
    });
  });

  describe('taskless diff and verify mode (PLAY-075)', () => {
    const CLI = path.join(ROOT, 'scripts', 'sync-playbook.mjs');

    function runGitIn(dir, args) {
      return execFileSync('git', args, { cwd: dir, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
    }

    function runCliIn(dir, script, args) {
      try {
        const stdout = execFileSync(process.execPath, [script, ...args], {
          cwd: dir,
          encoding: 'utf8',
          stdio: ['ignore', 'pipe', 'pipe'],
        });
        return { code: 0, stdout };
      } catch (err) {
        if (err.status === undefined) throw err;
        return { code: err.status, stdout: `${err.stdout || ''}${err.stderr || ''}` };
      }
    }

    function makeStandaloneRepo({ initGit = true, commit = true, scripts } = {}) {
      const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gate-diff-'));
      fs.mkdirSync(path.join(dir, 'src'), { recursive: true });
      fs.writeFileSync(
        path.join(dir, 'package.json'),
        JSON.stringify({
          name: 'standalone-app',
          scripts: scripts ?? {
            typecheck: 'node -e "process.exit(0)"',
            test: 'node -e "process.exit(0)"',
          },
        }),
      );
      fs.writeFileSync(path.join(dir, 'src', 'index.ts'), 'export const answer = 42;\n', 'utf8');

      if (initGit) {
        runGitIn(dir, ['init']);
        runGitIn(dir, ['config', 'user.email', 'test@example.com']);
        runGitIn(dir, ['config', 'user.name', 'Test User']);
        if (commit) {
          runGitIn(dir, ['add', '.']);
          runGitIn(dir, ['commit', '-m', 'init']);
        }
      }
      return dir;
    }

    test('gate-qa.mjs --diff and playbook verify pass on standalone repo without backlog/tasks or .gripm', () => {
      const dir = makeStandaloneRepo();
      try {
        assert.equal(fs.existsSync(path.join(dir, 'backlog')), false);
        assert.equal(fs.existsSync(path.join(dir, '.gripm')), false);

        const diffRes = runCliIn(dir, GATE, ['--diff']);
        assert.equal(diffRes.code, 0, diffRes.stdout);
        assert.match(diffRes.stdout, /VERIFY PASSED/);
        assert.match(diffRes.stdout, /standalone mode \(no backlog\/tasks directory\)/);

        const verifyRes = runCliIn(dir, CLI, ['verify']);
        assert.equal(verifyRes.code, 0, verifyRes.stdout);
        assert.match(verifyRes.stdout, /VERIFY PASSED/);

        const gateDiffRes = runCliIn(dir, CLI, ['gate', '--diff']);
        assert.equal(gateDiffRes.code, 0, gateDiffRes.stdout);
        assert.match(gateDiffRes.stdout, /VERIFY PASSED/);
      } finally {
        fs.rmSync(dir, { recursive: true, force: true });
      }
    });

    test('handles unborn HEAD (git init with staged/untracked changes), --base ref, and non-git directories', () => {
      const unbornDir = makeStandaloneRepo({ initGit: true, commit: false });
      try {
        runGitIn(unbornDir, ['add', 'package.json']);
        const unbornRes = runCliIn(unbornDir, GATE, ['--diff']);
        assert.equal(unbornRes.code, 0, unbornRes.stdout);
        assert.match(unbornRes.stdout, /unborn HEAD/);
        assert.match(unbornRes.stdout, /src\/index\.ts/);
      } finally {
        fs.rmSync(unbornDir, { recursive: true, force: true });
      }

      const baseDir = makeStandaloneRepo({ initGit: true, commit: true });
      try {
        fs.writeFileSync(path.join(baseDir, 'src', 'feature.ts'), 'export const ok = true;\n', 'utf8');
        runGitIn(baseDir, ['add', '.']);
        runGitIn(baseDir, ['commit', '-m', 'feat']);
        const baseRes = runCliIn(baseDir, GATE, ['--diff', '--base', 'HEAD~1']);
        assert.equal(baseRes.code, 0, baseRes.stdout);
        assert.match(baseRes.stdout, /Git diff vs HEAD~1/);
        assert.match(baseRes.stdout, /src\/feature\.ts/);

        const badBaseRes = runCliIn(baseDir, GATE, ['--diff', '--base', 'nonexistent-ref']);
        assert.equal(badBaseRes.code, 2, badBaseRes.stdout);
        assert.match(badBaseRes.stdout, /invalid git base ref/);
      } finally {
        fs.rmSync(baseDir, { recursive: true, force: true });
      }

      const nonGitDir = makeStandaloneRepo({ initGit: false });
      try {
        const nonGitRes = runCliIn(nonGitDir, GATE, ['--diff']);
        assert.equal(nonGitRes.code, 0, nonGitRes.stdout);
        assert.match(nonGitRes.stdout, /git repository not detected/);
        assert.match(nonGitRes.stdout, /VERIFY PASSED/);
      } finally {
        fs.rmSync(nonGitDir, { recursive: true, force: true });
      }
    });

    test('detects anti-slop type evasions in diff or untracked files and enforces --strict LOC / failing tests', () => {
      const dir = makeStandaloneRepo();
      try {
        // Untracked file with type evasion must fail --diff and --diff --no-run
        fs.writeFileSync(path.join(dir, 'src', 'bad.ts'), 'export const x = ({} as unknown as string);\n', 'utf8');
        const slopRes = runCliIn(dir, GATE, ['--diff']);
        assert.equal(slopRes.code, 1, slopRes.stdout);
        assert.match(slopRes.stdout, /anti-slop: type evasion "as unknown as" detected in src\/bad\.ts/);
        assert.match(slopRes.stdout, /VERIFY FAILED/);

        const noRunFail = runCliIn(dir, GATE, ['--diff', '--no-run']);
        assert.equal(noRunFail.code, 1, noRunFail.stdout);

        // Remove bad.ts -> --no-run exits 2 cleanly
        fs.unlinkSync(path.join(dir, 'src', 'bad.ts'));
        const noRunOk = runCliIn(dir, GATE, ['--diff', '--no-run']);
        assert.equal(noRunOk.code, 2, noRunOk.stdout);
        assert.match(noRunOk.stdout, /DIFF INSPECTION PASSED/);

        // Oversized file blocks with --strict
        fs.writeFileSync(path.join(dir, 'src', 'huge.ts'), 'export const a = 1;\n'.repeat(1020), 'utf8');
        const strictRes = runCliIn(dir, GATE, ['--diff', '--strict']);
        assert.equal(strictRes.code, 1, strictRes.stdout);
        assert.match(strictRes.stdout, /exceeding the 1000-line hard ceiling/);

        // Failing test script blocks --diff
        fs.unlinkSync(path.join(dir, 'src', 'huge.ts'));
        fs.writeFileSync(
          path.join(dir, 'package.json'),
          JSON.stringify({ name: 'standalone-app', scripts: { test: 'node -e "process.exit(1)"' } }),
        );
        const testFailRes = runCliIn(dir, GATE, ['--diff']);
        assert.equal(testFailRes.code, 1, testFailRes.stdout);
        assert.match(testFailRes.stdout, /Headless tests: exit code 1/);
      } finally {
        fs.rmSync(dir, { recursive: true, force: true });
      }
    });
  });

  describe('done <-> releasedAt bidirectional integrity (PLAY-090)', () => {
    const REVIEWER = path.join(ROOT, 'scripts', 'gate-review-items.mjs');

    function runGitIn(dir, args) {
      return execFileSync('git', args, { cwd: dir, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
    }

    function runCliIn(dir, script, args) {
      try {
        const stdout = execFileSync(process.execPath, [script, ...args], {
          cwd: dir,
          encoding: 'utf8',
          stdio: ['ignore', 'pipe', 'pipe'],
        });
        return { code: 0, stdout };
      } catch (err) {
        if (err.status === undefined) throw err;
        return { code: err.status, stdout: `${err.stdout || ''}${err.stderr || ''}` };
      }
    }

    function makeBacklogRepo({ tasks = {}, sprints = [], initGit = true } = {}) {
      const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gate-release-'));
      const tasksDir = path.join(dir, 'backlog', 'tasks');
      fs.mkdirSync(tasksDir, { recursive: true });
      fs.writeFileSync(
        path.join(dir, 'package.json'),
        JSON.stringify({
          name: 'release-check-app',
          scripts: {
            typecheck: 'node -e "process.exit(0)"',
            test: 'node -e "process.exit(0)"',
          },
        }),
      );
      if (sprints.length > 0) {
        fs.writeFileSync(path.join(dir, 'backlog', 'sprints.json'), JSON.stringify({ sprints }, null, 2));
      }
      for (const [name, content] of Object.entries(tasks)) {
        fs.writeFileSync(path.join(tasksDir, name), content, 'utf8');
      }
      if (initGit) {
        runGitIn(dir, ['init']);
        runGitIn(dir, ['config', 'user.email', 'test@example.com']);
        runGitIn(dir, ['config', 'user.name', 'Test User']);
        runGitIn(dir, ['add', '.']);
        runGitIn(dir, ['commit', '-m', 'init']);
      }
      return dir;
    }

    test('inspectTask flags non-done tasks with releasedAt/released_at and scoped done tasks without releasedAt', () => {
      const reviewWithCamel = makeTask({ id: 'PLAY-910', status: 'review', extra: 'releasedAt: v1.0.0' });
      const camelFailures = inspectFile(reviewWithCamel.file);
      assert.ok(camelFailures.some((f) => /releasedAt \("v1\.0\.0"\).*status is "review"/.test(f)));
      fs.rmSync(reviewWithCamel.dir, { recursive: true, force: true });

      const doingWithSnake = makeTask({ id: 'PLAY-911', status: 'doing', extra: 'released_at: v1.0.0' });
      const snakeFailures = inspectFile(doingWithSnake.file);
      assert.ok(snakeFailures.some((f) => /releasedAt \("v1\.0\.0"\).*status is "doing"/.test(f)));
      fs.rmSync(doingWithSnake.dir, { recursive: true, force: true });

      const doneNoRelease = makeTask({ id: 'PLAY-912', status: 'done' });
      const doneContent = fs.readFileSync(doneNoRelease.file, 'utf8');
      const doneFm = readFrontmatter(doneContent);

      const historicalWarnings = [];
      const historicalFailures = inspectTask({ content: doneContent, frontmatter: doneFm }, new Map(), {
        warnings: historicalWarnings,
      });
      assert.equal(historicalFailures.some((f) => /without releasedAt/.test(f)), false);
      assert.equal(historicalWarnings.length, 1);

      const strictFailures = inspectTask({ content: doneContent, frontmatter: doneFm }, new Map(), {
        strict: true,
      });
      assert.ok(strictFailures.some((f) => /status is "done" without releasedAt\/released_at \(--strict\)/.test(f)));

      const activeFailures = inspectTask({ content: doneContent, frontmatter: doneFm }, new Map(), {
        inActiveSprint: true,
      });
      assert.ok(activeFailures.some((f) => /status is "done" without releasedAt\/released_at/.test(f)));

      const diffFailures = inspectTask({ content: doneContent, frontmatter: doneFm }, new Map(), {
        inDiff: true,
      });
      assert.ok(diffFailures.some((f) => /modified\/added in current git diff/.test(f)));
      fs.rmSync(doneNoRelease.dir, { recursive: true, force: true });
    });

    test('blocks active-sprint done task without releasedAt in review and diff gates', () => {
      const { file: activeFile, dir: tmp1 } = makeTask({
        id: 'DEV-101',
        status: 'done',
        extra: 'sprint_id: SPRINT-ACTIVE',
      });
      const content = fs.readFileSync(activeFile, 'utf8');
      fs.rmSync(tmp1, { recursive: true, force: true });

      const dir = makeBacklogRepo({
        tasks: { 'DEV-101.md': content },
        sprints: [{ id: 'SPRINT-ACTIVE', status: 'active' }],
      });
      try {
        const revRes = runCliIn(dir, REVIEWER, ['--root', dir]);
        assert.equal(revRes.code, 1, revRes.stdout);
        assert.match(revRes.stdout, /DEV-101.*status is "done" without releasedAt\/released_at \(active sprint "SPRINT-ACTIVE"\)/);

        const diffRes = runCliIn(dir, GATE, ['--diff', '--no-run', '--root', dir]);
        assert.equal(diffRes.code, 1, diffRes.stdout);
        assert.match(diffRes.stdout, /DEV-101.*status is "done" without releasedAt\/released_at \(active sprint "SPRINT-ACTIVE"\)/);
      } finally {
        fs.rmSync(dir, { recursive: true, force: true });
      }
    });

    test('blocks git-diff modified/added done task without releasedAt in review and diff gates', () => {
      const { file: doingFile, dir: tmp1 } = makeTask({ id: 'DEV-102', status: 'doing' });
      const doingContent = fs.readFileSync(doingFile, 'utf8');
      fs.rmSync(tmp1, { recursive: true, force: true });

      const dir = makeBacklogRepo({
        tasks: { 'DEV-102.md': doingContent },
      });
      try {
        // Modify committed task to done without releasedAt -> in git diff
        fs.writeFileSync(
          path.join(dir, 'backlog', 'tasks', 'DEV-102.md'),
          doingContent.replace('status: doing', 'status: done'),
          'utf8',
        );

        const revRes = runCliIn(dir, REVIEWER, ['--root', dir]);
        assert.equal(revRes.code, 1, revRes.stdout);
        assert.match(revRes.stdout, /DEV-102.*modified\/added in current git diff/);

        const diffRes = runCliIn(dir, GATE, ['--diff', '--no-run', '--root', dir]);
        assert.equal(diffRes.code, 1, diffRes.stdout);
        assert.match(diffRes.stdout, /DEV-102.*modified\/added in current git diff/);
      } finally {
        fs.rmSync(dir, { recursive: true, force: true });
      }
    });

    test('blocks non-done task declaring releasedAt or released_at in review and diff gates', () => {
      const { file: readyFile, dir: tmp1 } = makeTask({
        id: 'DEV-103',
        status: 'ready',
        extra: 'released_at: v2.1.0',
      });
      const readyContent = fs.readFileSync(readyFile, 'utf8');
      fs.rmSync(tmp1, { recursive: true, force: true });

      const dir = makeBacklogRepo({
        tasks: { 'DEV-103.md': readyContent },
      });
      try {
        const revRes = runCliIn(dir, REVIEWER, ['--root', dir]);
        assert.equal(revRes.code, 1, revRes.stdout);
        assert.match(revRes.stdout, /DEV-103.*releasedAt \("v2\.1\.0"\).*status is "ready"/);

        const diffRes = runCliIn(dir, GATE, ['--diff', '--no-run', '--root', dir]);
        assert.equal(diffRes.code, 1, diffRes.stdout);
        assert.match(diffRes.stdout, /DEV-103.*releasedAt \("v2\.1\.0"\).*status is "ready"/);
      } finally {
        fs.rmSync(dir, { recursive: true, force: true });
      }
    });

    test('warns on historical done task without releasedAt by default and blocks under --strict', () => {
      const { file: oldDoneFile, dir: tmp1 } = makeTask({
        id: 'DEV-104',
        status: 'done',
        extra: 'sprint_id: SPRINT-OLD',
      });
      const oldDoneContent = fs.readFileSync(oldDoneFile, 'utf8');
      fs.rmSync(tmp1, { recursive: true, force: true });

      const { file: validDoneFile, dir: tmp2 } = makeTask({
        id: 'DEV-105',
        status: 'done',
        extra: 'releasedAt: v1.0.0',
      });
      const validDoneContent = fs.readFileSync(validDoneFile, 'utf8');
      fs.rmSync(tmp2, { recursive: true, force: true });

      const dir = makeBacklogRepo({
        tasks: {
          'DEV-104.md': oldDoneContent,
          'DEV-105.md': validDoneContent,
        },
        sprints: [{ id: 'SPRINT-OLD', status: 'closed' }],
      });
      try {
        const revWarn = runCliIn(dir, REVIEWER, ['--root', dir]);
        assert.equal(revWarn.code, 0, revWarn.stdout);
        assert.match(revWarn.stdout, /historical done task DEV-104.*lacks releasedAt\/released_at/);

        const diffWarn = runCliIn(dir, GATE, ['--diff', '--no-run', '--root', dir]);
        assert.equal(diffWarn.code, 2, diffWarn.stdout);
        assert.match(diffWarn.stdout, /historical done task DEV-104.*lacks releasedAt\/released_at/);

        const revStrict = runCliIn(dir, REVIEWER, ['--root', dir, '--strict']);
        assert.equal(revStrict.code, 1, revStrict.stdout);
        assert.match(revStrict.stdout, /DEV-104.*status is "done" without releasedAt\/released_at \(--strict\)/);

        const diffStrict = runCliIn(dir, GATE, ['--diff', '--no-run', '--root', dir, '--strict']);
        assert.equal(diffStrict.code, 1, diffStrict.stdout);
        assert.match(diffStrict.stdout, /DEV-104.*status is "done" without releasedAt\/released_at \(--strict\)/);
      } finally {
        fs.rmSync(dir, { recursive: true, force: true });
      }
    });
  });

});
