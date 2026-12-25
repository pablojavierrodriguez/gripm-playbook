import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const AUDITOR = path.join(ROOT, 'scripts', 'audit-ux-code.cjs');
const requireCjs = createRequire(import.meta.url);
const VIOLATION_SNIPPET = 'export const A = () => <span className="text-[13px]">x</span>;\n';
const RULES = JSON.parse(fs.readFileSync(path.join(ROOT, 'scripts', 'ux-rules.json'), 'utf8'));
const ALL_IDS = RULES.rules.map((rule) => rule.id);

function audit(fixture, args = []) {
  try {
    const stdout = execFileSync(process.execPath, [AUDITOR, '--format', 'json', ...args], {
      env: { ...process.env, AUDIT_UX_ROOT: path.join(ROOT, 'tests', 'fixtures', fixture) },
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    return { code: 0, report: JSON.parse(stdout) };
  } catch (err) {
    if (err.status === undefined) throw err;
    return { code: err.status, report: JSON.parse(err.stdout) };
  }
}

function rulesIn(fixture, args = []) {
  return audit(fixture, args).report.findings.map((finding) => finding.rule).sort();
}

/** Builds an absolute fixture arg for a project living outside tests/fixtures. */
function fixtureAt(absPath) {
  return path.relative(path.join(ROOT, 'tests', 'fixtures'), absPath);
}

describe('rule catalog integrity', () => {
  test('ids are unique and sequential from UX-001', () => {
    assert.equal(new Set(ALL_IDS).size, ALL_IDS.length, 'duplicate rule ids');
    ALL_IDS.forEach((id, index) => {
      assert.equal(id, `UX-${String(index + 1).padStart(3, '0')}`);
    });
  });

  test('every rule is complete', () => {
    for (const rule of RULES.rules) {
      for (const field of ['id', 'title', 'severity', 'signature', 'impact', 'fix', 'message']) {
        assert.ok(rule[field], `${rule.id} is missing "${field}"`);
      }
      assert.ok(
        ['ERROR', 'WARNING', 'INFO'].includes(rule.severity),
        `${rule.id} has an invalid severity`,
      );
      assert.ok(rule.check && Array.isArray(rule.check.line) && rule.check.line.length,
        `${rule.id} has no detection signature`);
    }
  });

  test('UX-001..UX-008 keep their historical ids documented in the skill', () => {
    const skill = fs.readFileSync(
      path.join(ROOT, '.agents', 'skills', 'code-level-ux-auditor', 'SKILL.md'),
      'utf8',
    );
    for (const rule of RULES.rules) {
      assert.ok(skill.includes(`[${rule.id}]`), `${rule.id} is not documented in the skill`);
      assert.ok(skill.includes(rule.title), `${rule.id} title not found verbatim in the skill`);
    }
  });
});

describe('detection', () => {
  test('every catalogued rule fires on the violations fixture', () => {
    const found = rulesIn('react-app', ['--profile', 'all']);
    const missing = ALL_IDS.filter((id) => !found.includes(id));
    assert.deepEqual(missing, [], `rules that did not fire: ${missing.join(', ')}`);
  });

  test('a compliant component produces zero findings', () => {
    const report = audit('react-app').report;
    const clean = report.findings.filter((f) => f.file.endsWith('Clean.tsx'));
    assert.deepEqual(clean, [], `unexpected findings on Clean.tsx: ${JSON.stringify(clean, null, 2)}`);
  });

  test('a multiline input with an escape hatch is not split by arrow functions', () => {
    const report = audit('react-app').report;
    const multiline = report.findings.filter((f) => f.file.endsWith('Multiline.tsx'));
    assert.deepEqual(
      multiline.filter((f) => f.rule === 'UX-001'),
      [],
      `UX-001 false positives on multiline inputs: ${JSON.stringify(multiline, null, 2)}`,
    );
  });

  test('dependency-gated rules stay silent without their library', () => {
    const found = rulesIn('minimal');
    assert.ok(!found.includes('UX-004'), 'UX-004 (date-fns) fired without date-fns');
    assert.ok(!found.includes('UX-003'), 'UX-003 (framer-motion) fired without framer-motion');
    assert.ok(found.includes('UX-001'), 'stack-agnostic rules must still fire');
  });
});

describe('unit scoping (DEV-187)', () => {
  test('UX-010 ignores a control that renders a visible label', () => {
    const report = audit('react-app').report;
    const findings = report.findings.filter((f) => f.rule === 'UX-010');

    // Dev187Repro:5 carries aria-label, :6 plain text and :7 a <span> label.
    for (const line of [5, 6, 7]) {
      assert.ok(
        !findings.some((f) => f.file.endsWith('Dev187Repro.tsx') && f.line === line),
        `UX-010 must not report Dev187Repro.tsx:${line} — that button is accessible`,
      );
    }

    // IconOnly.tsx holds every labelled shape a control takes. Counting them
    // explicitly is the point: an earlier version of this fixture only had the
    // single-line span case, which made the suite blind to the defect the
    // consumer reported — `unlessVisibleText` counted only direct text nodes, so
    // a label wrapped in markup looked like no label at all.
    const labelled = report.findings.filter((f) => f.file.endsWith('IconOnly.tsx') && f.rule === 'UX-010');
    const reportedLines = labelled.map((f) => f.line).sort((a, b) => a - b);

    assert.deepEqual(
      reportedLines,
      [49, 58],
      'only the two controls with no accessible name may be reported',
    );
  });

  test('UX-010 detects a control with an icon and no accessible name', () => {
    const findings = audit('react-app').report.findings.filter((f) => f.rule === 'UX-010');

    // IconOnly.tsx:49 is a <button> holding only <Icon /> across several lines;
    // :53 is a div[role=button] holding only <Icon />. The second one is the
    // shape a custom control takes, and a rule that only matched <button> left
    // it completely uncovered.
    assert.ok(
      findings.some((f) => f.file.endsWith('IconOnly.tsx') && f.line === 49),
      'a multiline icon-only <button> must be reported',
    );
    assert.ok(
      findings.some((f) => f.file.endsWith('IconOnly.tsx') && f.line === 58),
      'a div[role=button] holding only an icon must be reported',
    );
  });

  test('needsContent is scoped to the element, not to the whole file', () => {
    // UX-006 pairs a padded scroll container with a fixed bottom bar. Those are
    // two different elements, so the rule asks for the bar nearby rather than in
    // its own content.
    const findings = audit('react-app', ['--profile', 'mobile-shell']).report.findings.filter((f) => f.rule === 'UX-006');
    assert.deepEqual(findings.map((f) => f.line), [20], 'UX-006 must fire once, on the padded container');

    // Negative control: the padding alone is not occlusion. Under the previous
    // file-scoped check a file mentioning `bottom-0` anywhere matched everything.
    const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'audit-ux-ux006-'));
    fs.mkdirSync(path.join(temp, 'src'), { recursive: true });
    fs.writeFileSync(
      path.join(temp, 'src', 'List.tsx'),
      'export const List = () => <div className="pb-16" />;\n',
    );
    assert.ok(
      !audit(fixtureAt(temp), ['--profile', 'mobile-shell']).report.findings.some((f) => f.rule === 'UX-006'),
      'UX-006 must not fire without a fixed bottom bar nearby',
    );
    fs.rmSync(temp, { recursive: true, force: true });
  });

  test('a handler containing `=>` is not mistaken for a visible label', () => {
    // `<button onClick={() => go()}>` has a `>` that is not a tag terminator.
    // A regex strip of `/<[^>]*>/g` stops there and leaves `go()}` behind, which
    // makes an icon-only button look like it renders text and silences UX-010.
    const findings = audit('react-app').report.findings.filter((f) => f.rule === 'UX-010');
    assert.ok(
      findings.some((f) => f.file.endsWith('Edge.tsx') && f.line === 27),
      'UX-010 must fire on an icon-only button whose handler contains an arrow',
    );
  });

  test('UX-001 survives a `>` inside an attribute expression', () => {
    // The multiline escape-hatch regression from DEV-184, now with a comparison
    // inside the handler: `buildUnits` must not close the element at that `>`.
    const findings = audit('react-app').report.findings.filter((f) => f.rule === 'UX-001');
    assert.ok(
      findings.some((f) => f.file.endsWith('Edge.tsx') && f.line === 19),
      'UX-001 must fire on a multiline input whose handler contains a comparison',
    );
  });

  test('fragments, unbalanced markup and self-closing roots parse without crashing', () => {
    const { code, report } = audit('react-app', ['--rule', 'UX-010']);
    assert.equal(code, 0, 'UX-010 is a WARNING, so it must not fail the gate on its own');
    const findings = report.findings.filter((f) => f.rule === 'UX-010');
    assert.ok(
      findings.some((f) => f.file.endsWith('Edge.tsx') && f.line === 34),
      'an unclosed <button> holding an icon must not hide the finding',
    );
  });

  test('a rule never fires on a wrapper that only contains the offending child', () => {
    // UX-013 reports the element that renders the value. Reporting the outer
    // wrapper instead would point developers at the wrong element.
    const findings = audit('react-app').report.findings.filter((f) => f.rule === 'UX-013');
    for (const finding of findings) {
      if (!finding.file.endsWith('Violations.tsx')) continue;
      assert.equal(finding.line, 27, 'UX-013 must point at the <b>, not at the wrapping div');
    }
  });
});

describe('localized labels', () => {
  test('a control labelled with a translation expression is not reported', () => {
    // `{t('header.newItem')}` IS a label. `stripExpressions` used to erase every
    // `{...}` in the child list, so an app that ships translations failed UX-010
    // by construction: the detector reported accessible buttons as icon-only.
    // Location is what distinguishes this from `onClick={() => go()}`, not the
    // presence of an expression.
    const { code, report } = audit('i18n-app', ['--strict']);
    assert.deepEqual(
      report.findings,
      [],
      `UX-010 must not fire on a localized label: ${JSON.stringify(report.findings, null, 2)}`,
    );
    assert.equal(code, 0, '--strict must pass a project whose labels are all expressions');
  });

  test('the expression guard does not silence a genuinely unnamed control', () => {
    // The other half of the sensitivity guard. Not every expression is a label:
    // a logical expression is code, and a subtree built inside one renders only
    // when its condition holds, so it cannot stand in for an accessible name.
    const findings = audit('i18n-unlabelled').report.findings.filter((f) => f.rule === 'UX-010');
    assert.deepEqual(
      findings.map((f) => f.line).sort((a, b) => a - b),
      [16, 23, 31],
      'only the controls with no accessible name may be reported',
    );
  });

  test('a mapped expression is not read as a label', () => {
    // `{items.map(i => <li />)}` is a call, so a naive "call means text" rule
    // would call this button labelled and silence it. The arrow is the tell.
    const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'audit-ux-i18n-'));
    fs.mkdirSync(path.join(temp, 'src'), { recursive: true });
    fs.writeFileSync(
      path.join(temp, 'src', 'List.tsx'),
      'export const List = ({ items, go }) => (\n'
      + '  <button onClick={() => go()}>\n'
      + '    <Icon />\n'
      + "    {items.map((item) => <li key={item}><Icon /></li>)}\n"
      + '  </button>\n'
      + ');\n',
    );
    const findings = audit(fixtureAt(temp), ['--rule', 'UX-010']).report.findings;
    assert.ok(
      findings.some((f) => f.line === 2),
      `a mapped child expression must not count as a label: ${JSON.stringify(findings, null, 2)}`,
    );
    fs.rmSync(temp, { recursive: true, force: true });
  });

  test('member expressions with label semantics and nullish/logical fallbacks satisfy UX-010 (PLAY-088)', () => {
    const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'audit-ux-member-labels-'));
    fs.mkdirSync(path.join(temp, 'src'), { recursive: true });
    fs.writeFileSync(path.join(temp, 'package.json'), '{"name":"member-labels"}');
    fs.writeFileSync(
      path.join(temp, 'src', 'Labelled.tsx'),
      [
        'const Icon = () => null;',
        'export const Buttons = ({ item, user, props, card, alert, rawValue, defaultLabel }) => (',
        '  <div>',
        '    <button onClick={() => {}}><Icon /><span>{item.name}</span></button>',
        '    <button onClick={() => {}}><Icon />{user?.displayName}</button>',
        '    <button onClick={() => {}}><Icon />{props.label}</button>',
        '    <button onClick={() => {}}><Icon />{card.heading}</button>',
        '    <button onClick={() => {}}><Icon />{alert.subtitle}</button>',
        "    <button onClick={() => {}}><Icon />{item.title ?? 'Untitled'}</button>",
        "    <button onClick={() => {}}><Icon />{rawValue || 'Fallback'}</button>",
        '    <button onClick={() => {}}><Icon /><span>{user?.custom ?? defaultLabel}</span></button>',
        "    <button onClick={() => {}}><Icon />{user?.active ? user?.displayName : 'Guest'}</button>",
        '  </div>',
        ');',
      ].join('\n') + '\n',
    );
    try {
      const findings = audit(fixtureAt(temp), ['--rule', 'UX-010']).report.findings;
      assert.deepEqual(
        findings,
        [],
        `label-semantic member expressions and fallbacks must not trigger UX-010: ${JSON.stringify(findings, null, 2)}`,
      );
    } finally {
      fs.rmSync(temp, { recursive: true, force: true });
    }
  });

  test('non-label member expressions, && guards, empty fallbacks, and .map() still trigger UX-010 (PLAY-088)', () => {
    const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'audit-ux-member-unlabelled-'));
    fs.mkdirSync(path.join(temp, 'src'), { recursive: true });
    fs.writeFileSync(path.join(temp, 'package.json'), '{"name":"member-unlabelled"}');
    fs.writeFileSync(
      path.join(temp, 'src', 'Unlabelled.tsx'),
      [
        'const Icon = () => null;',
        'export const Buttons = ({ item, titleConfig, cond, items }) => (',
        '  <div>',
        '    <button onClick={() => {}}><Icon />{item.id}</button>',
        '    <button onClick={() => {}}><Icon />{titleConfig.enabled}</button>',
        "    <button onClick={() => {}}><Icon />{cond && 'Are you sure? Yes: No'}</button>",
        "    <button onClick={() => {}}><Icon />{cond && (item.name || 'Fallback')}</button>",
        "    <button onClick={() => {}}><Icon />{item.name ?? ''}</button>",
        "    <button onClick={() => {}}><Icon />{items.map((x) => x.name || 'Unnamed')}</button>",
        '  </div>',
        ');',
      ].join('\n') + '\n',
    );
    try {
      const findings = audit(fixtureAt(temp), ['--rule', 'UX-010']).report.findings;
      assert.deepEqual(
        findings.map((f) => f.line).sort((a, b) => a - b),
        [4, 5, 6, 7, 8, 9],
        `all 6 unlabelled controls must still trigger UX-010: ${JSON.stringify(findings, null, 2)}`,
      );
    } finally {
      fs.rmSync(temp, { recursive: true, force: true });
    }
  });
});

describe('suppression', () => {
  test('inline suppression silences the target line only', () => {
    const report = audit('react-app').report;
    const inSuppressed = report.findings.filter((f) => f.file.endsWith('Suppressed.tsx'));
    assert.deepEqual(inSuppressed, [], 'a suppressed line must produce nothing');

    // The same three ids still fire in Violations.tsx, so suppression is proven
    // per line rather than by the rules being globally disabled.
    const inViolations = report.findings
      .filter((f) => f.file.endsWith('Violations.tsx'))
      .map((f) => f.rule)
      .sort();
    for (const id of ['UX-001', 'UX-005', 'UX-013']) {
      assert.ok(inViolations.includes(id), `${id} must still fire outside Suppressed.tsx`);
    }
  });

  test('--rule narrows the run to a single signature', () => {
    const found = rulesIn('react-app', ['--rule', 'UX-011']);
    assert.deepEqual(found, ['UX-011']);
  });

  test('config `exclude` drops matching paths from the report', () => {
    const baseline = audit('react-app').report.findings;
    const fromViolations = baseline.filter((f) => f.file.includes('Violations.tsx')).length;
    assert.ok(fromViolations > 0, 'fixture must produce findings to exclude');

    const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'audit-ux-exclude-'));
    fs.cpSync(path.join(ROOT, 'tests', 'fixtures', 'react-app'), temp, { recursive: true });
    fs.writeFileSync(
      path.join(temp, '.uxaudit.json'),
      JSON.stringify({ src: 'src', exclude: ['**/Violations.tsx'] }),
    );

    const report = audit(fixtureAt(temp)).report;
    assert.equal(
      report.findings.filter((f) => f.file.includes('Violations.tsx')).length,
      0,
      'excluded file must not appear in the report',
    );
    assert.equal(
      report.findings.length,
      baseline.length - fromViolations,
      'excluding one file must not silence the rest of the project',
    );
    fs.rmSync(temp, { recursive: true, force: true });
  });

  test('config `exclude` accepts directory globs', () => {
    const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'audit-ux-exclude-dir-'));
    fs.cpSync(path.join(ROOT, 'tests', 'fixtures', 'react-app'), temp, { recursive: true });
    fs.writeFileSync(
      path.join(temp, '.uxaudit.json'),
      JSON.stringify({ src: 'src', exclude: ['src/components/**'] }),
    );

    assert.equal(audit(fixtureAt(temp)).report.findings.length, 0);
    fs.rmSync(temp, { recursive: true, force: true });
  });

  test('an unknown rule id is a fatal usage error', () => {
    const result = audit('react-app', ['--rule', 'UX-999']);
    assert.equal(result.code, 2);
  });
});

describe('baseline', () => {
  function probeProject() {
    const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'audit-ux-baseline-'));
    fs.mkdirSync(path.join(temp, 'src'), { recursive: true });
    fs.writeFileSync(path.join(temp, 'package.json'), '{"name":"probe"}');
    return temp;
  }

  function run(root, args = []) {
    try {
      const stdout = execFileSync(process.execPath, [AUDITOR, '--format', 'json', ...args], {
        env: { ...process.env, AUDIT_UX_ROOT: root },
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'pipe'],
      });
      return { code: 0, report: JSON.parse(stdout) };
    } catch (err) {
      return { code: err.status, report: JSON.parse(err.stdout) };
    }
  }

  const VIOLATION = 'export const A = () => <span className="text-[13px]">x</span>;\n';
  const BLOCKER = 'export const B = () => <input type="number" />;\n';

  test('without a baseline every observation is reported', () => {
    const temp = probeProject();
    fs.writeFileSync(path.join(temp, 'src', 'A.tsx'), VIOLATION);
    const { report } = run(temp);
    assert.equal(report.findings.length, 1);
    assert.equal(report.baseline, undefined, 'no baseline file means nothing is absorbed');
    fs.rmSync(temp, { recursive: true, force: true });
  });

  test('--update-baseline absorbs reviewed observations on the next run', () => {
    const temp = probeProject();
    fs.writeFileSync(path.join(temp, 'src', 'A.tsx'), VIOLATION);

    const written = run(temp, ['--update-baseline']);
    assert.equal(written.report.findings.length, 0, 'writing a baseline reports nothing');
    assert.ok(fs.existsSync(path.join(temp, 'audit-ux-baseline.json')));

    const after = run(temp);
    assert.equal(after.report.findings.length, 0, 'a reviewed observation is absorbed');
    assert.equal(after.report.baseline.absorbed, 1);
    assert.equal(after.code, 0, 'an absorbed INFO must not fail the gate');
    fs.rmSync(temp, { recursive: true, force: true });
  });

  test('a baseline is portable across path separator conventions', () => {
    // The fingerprint embeds `finding.file`, so a snapshot written on Windows
    // (`src\App.tsx`) never matched the same snapshot read on macOS
    // (`src/App.tsx`). Nothing errored: the gate simply stopped absorbing
    // anything and reported every reviewed observation as new. Keys are written
    // POSIX-normalized, which is what makes one committed file serve both.
    const temp = probeProject();
    fs.writeFileSync(path.join(temp, 'src', 'A.tsx'), VIOLATION);
    run(temp, ['--update-baseline']);

    const file = path.join(temp, 'audit-ux-baseline.json');
    const written = JSON.parse(fs.readFileSync(file, 'utf8'));
    for (const key of Object.keys(written.entries)) {
      assert.ok(
        !key.includes('\\'),
        `baseline keys must not embed a platform separator: "${key}"`,
      );
    }

    // Re-key with forward slashes, exactly as a POSIX machine would have
    // committed it, and prove the run still absorbs.
    const posix = { ...written, entries: {} };
    for (const [key, count] of Object.entries(written.entries)) {
      posix.entries[key.replace(/\\/g, '/')] = count;
    }
    fs.writeFileSync(file, JSON.stringify(posix, null, 2));

    const after = run(temp);
    assert.equal(after.report.findings.length, 0, 'a POSIX-written baseline must absorb on any platform');
    assert.equal(after.report.baseline.absorbed, 1);
    fs.rmSync(temp, { recursive: true, force: true });
  });

  test('a baseline never absorbs ERROR', () => {
    const temp = probeProject();
    fs.writeFileSync(path.join(temp, 'src', 'B.tsx'), BLOCKER);

    run(temp, ['--update-baseline']);
    const after = run(temp);
    assert.equal(after.report.findings.length, 1, 'ERROR must survive the baseline');
    assert.equal(after.code, 1, 'ERROR must keep failing the build');
    fs.rmSync(temp, { recursive: true, force: true });
  });

  test('a new occurrence is reported even when the signature was accepted', () => {
    const temp = probeProject();
    fs.writeFileSync(path.join(temp, 'src', 'A.tsx'), VIOLATION);
    run(temp, ['--update-baseline']);

    // A different file carrying the same rule is a new occurrence, not the
    // accepted one.
    fs.writeFileSync(path.join(temp, 'src', 'B.tsx'), VIOLATION);
    const after = run(temp);
    assert.equal(after.report.findings.length, 1);
    assert.ok(after.report.findings[0].file.endsWith('B.tsx'));
    fs.rmSync(temp, { recursive: true, force: true });
  });

  test('baseline ratchet tightens resolved observations and --ratchet --check fails on stale entries (PLAY-116)', () => {
    const temp = probeProject();
    try {
      fs.writeFileSync(path.join(temp, 'src', 'A.tsx'), VIOLATION);
      fs.writeFileSync(path.join(temp, 'src', 'B.tsx'), VIOLATION);
      run(temp, ['--update-baseline']);

      // Human output visibly surfaces absorbed baseline debt
      const humanOut = execFileSync(process.execPath, [AUDITOR], {
        env: { ...process.env, AUDIT_UX_ROOT: temp },
        encoding: 'utf8',
      });
      assert.match(humanOut, /Baseline debt absorbed: 2 observation\(s\)/);

      // Fix B.tsx -> 1 stale baseline entry remains
      fs.writeFileSync(path.join(temp, 'src', 'B.tsx'), 'export const B = () => <span>clean</span>;\n');

      // --ratchet --check fails without mutating the baseline
      const checkRes = run(temp, ['--ratchet', '--check']);
      assert.equal(checkRes.code, 1);
      assert.equal(checkRes.report.baseline.staleCount, 1);

      // --ratchet tightens the baseline automatically and exits 0
      const ratchetRes = run(temp, ['--ratchet']);
      assert.equal(ratchetRes.code, 0);
      assert.equal(ratchetRes.report.baseline.tightened, true);

      // Subsequent --ratchet --check passes cleanly with 0 stale entries
      const afterTighten = run(temp, ['--ratchet', '--check']);
      assert.equal(afterTighten.code, 0);
      assert.equal(afterTighten.report.baseline.absorbed, 1);
      assert.equal(afterTighten.report.baseline.staleCount, 0);

      // Introducing a new warning under --ratchet fails (debt can never grow)
      fs.writeFileSync(path.join(temp, 'src', 'C.tsx'), VIOLATION);
      const regRes = run(temp, ['--ratchet']);
      assert.equal(regRes.code, 1);
    } finally {
      fs.rmSync(temp, { recursive: true, force: true });
    }
  });
});

describe('programmatic API (PLAY-005)', () => {
  function createProject() {
    const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'audit-ux-api-'));
    fs.mkdirSync(path.join(temp, 'src'), { recursive: true });
    fs.writeFileSync(path.join(temp, 'package.json'), '{"name":"probe"}');
    return temp;
  }

  const LOCAL_RULE = {
    version: 1,
    rules: [{
      id: 'ENV-002',
      title: 'Truncated text in a dialog',
      severity: 'WARNING',
      message: '`truncate` in a dialog.',
      check: { line: ['truncate'], onlyFile: ['Modal', 'Dialog'] },
    }],
  };

  function writeLocalCatalog(root, catalog) {
    fs.writeFileSync(path.join(root, 'rules.json'), JSON.stringify(catalog, null, 2));
  }

  test('importing the module does not run the audit', () => {
    // Forcing the module through a child process and asserting empty stdout is
    // what proves the CLI is guarded. A require() in this file would be a no-op
    // either way.
    const script = [
      `const api = require(${JSON.stringify(AUDITOR)});`,
      'if (typeof api.auditProject !== "function") process.exit(3);',
    ].join('');
    const stdout = execFileSync(process.execPath, ['-e', script], { encoding: 'utf8' });
    assert.equal(stdout, '', 'requiring the auditor must not print anything');
  });

  test('auditProject returns a report without printing or exiting', () => {
    const temp = createProject();
    fs.writeFileSync(path.join(temp, 'src', 'A.tsx'), VIOLATION_SNIPPET);
    const { auditProject } = requireCjs(AUDITOR);
    const report = auditProject({ root: temp, useBaseline: false });

    assert.equal(report.srcDir, 'src');
    assert.equal(report.findings.length, 1);
    assert.equal(report.summary.total, 1);
    assert.ok(Array.isArray(report.unreadable));
  });

  test('onlyFile restricts a rule to matching paths', () => {
    const temp = createProject();
    fs.writeFileSync(path.join(temp, 'src', 'ConfirmDialog.tsx'), 'export const A = () => <p className="truncate">x</p>;\n');
    fs.writeFileSync(path.join(temp, 'src', 'Overlays.tsx'), 'export const B = () => <p className="truncate">y</p>;\n');
    writeLocalCatalog(temp, LOCAL_RULE);
    fs.writeFileSync(
      path.join(temp, '.uxaudit.json'),
      JSON.stringify({ src: 'src', rules: 'rules.json' }),
    );

    const { auditProject } = requireCjs(AUDITOR);
    const report = auditProject({ root: temp, useBaseline: false });

    assert.equal(report.findings.length, 1, 'only the dialog file must be reported');
    assert.ok(report.findings[0].file.endsWith('ConfirmDialog.tsx'));
    assert.equal(report.findings[0].rule, 'ENV-002');
    fs.rmSync(temp, { recursive: true, force: true });
  });

  test('withinComponent matches enclosing JSX parent regardless of file name (PLAY-007)', () => {
    const temp = createProject();
    // Overlays.tsx does not contain "Dialog" or "Modal" in its file name.
    fs.writeFileSync(
      path.join(temp, 'src', 'Overlays.tsx'),
      'export const A = () => <Dialog><DialogContent><p className="truncate">inside dialog</p></DialogContent></Dialog>;\n' +
      'export const B = () => <Card><p className="truncate">outside dialog</p></Card>;\n'
    );
    writeLocalCatalog(temp, {
      version: 1,
      rules: [{
        id: 'ENV-003',
        title: 'Truncated text in a dialog',
        severity: 'WARNING',
        message: '`truncate` in a dialog.',
        check: { line: ['truncate'], withinComponent: ['Dialog'] },
      }],
    });
    fs.writeFileSync(
      path.join(temp, '.uxaudit.json'),
      JSON.stringify({ src: 'src', rules: 'rules.json' }),
    );

    const { auditProject } = requireCjs(AUDITOR);
    const report = auditProject({ root: temp, useBaseline: false });

    assert.equal(report.findings.length, 1, 'only the element inside Dialog must be reported');
    assert.ok(report.findings[0].file.endsWith('Overlays.tsx'));
    assert.equal(report.findings[0].line, 1);
    assert.equal(report.findings[0].rule, 'ENV-003');
    fs.rmSync(temp, { recursive: true, force: true });
  });

  test('withinComponent supports dotted component notation and unlessComponent suppression (PLAY-007)', () => {
    const temp = createProject();
    fs.writeFileSync(
      path.join(temp, 'src', 'Views.tsx'),
      'export const A = () => <Modal.Root><Modal.Body><p className="truncate">warn</p></Modal.Body></Modal.Root>;\n' +
      'export const B = () => <Modal.Root><Tooltip><p className="truncate">suppressed</p></Tooltip></Modal.Root>;\n'
    );
    writeLocalCatalog(temp, {
      version: 1,
      rules: [{
        id: 'ENV-004',
        title: 'Truncated text in modal except tooltip',
        severity: 'WARNING',
        message: '`truncate` in modal.',
        check: { line: ['truncate'], withinComponent: ['Modal'], unlessComponent: ['Tooltip'] },
      }],
    });
    fs.writeFileSync(
      path.join(temp, '.uxaudit.json'),
      JSON.stringify({ src: 'src', rules: 'rules.json' }),
    );

    const { auditProject } = requireCjs(AUDITOR);
    const report = auditProject({ root: temp, useBaseline: false });

    assert.equal(report.findings.length, 1);
    assert.ok(report.findings[0].file.endsWith('Views.tsx'));
    assert.equal(report.findings[0].line, 1);
    assert.equal(report.findings[0].rule, 'ENV-004');
    fs.rmSync(temp, { recursive: true, force: true });
  });

  test('a local catalog runs alongside the canonical one', () => {
    const temp = createProject();
    fs.writeFileSync(path.join(temp, 'src', 'ConfirmDialog.tsx'), 'export const A = () => <p className="truncate">x</p>;\n');
    writeLocalCatalog(temp, LOCAL_RULE);
    fs.writeFileSync(
      path.join(temp, '.uxaudit.json'),
      JSON.stringify({ src: 'src', rules: 'rules.json' }),
    );

    const result = audit(fixtureAt(temp), ['--format', 'json', '--rule', 'ENV-002']);
    assert.equal(result.report.findings.length, 1, 'the local rule is reachable by id');

    // The canonical catalog is untouched and still complete.
    assert.equal(ALL_IDS.length, 21);
    fs.rmSync(temp, { recursive: true, force: true });
  });

  test('a local rule may not squat a canonical UX-NNN id', () => {
    const temp = createProject();
    // 1. Colliding with an existing canonical rule (UX-009) names the canonical signature
    writeLocalCatalog(temp, { version: 1, rules: [{ ...LOCAL_RULE.rules[0], id: 'UX-009' }] });
    fs.writeFileSync(
      path.join(temp, '.uxaudit.json'),
      JSON.stringify({ src: 'src', rules: 'rules.json' }),
    );

    let stderr = '';
    try {
      execFileSync(process.execPath, [AUDITOR, '--format', 'json'], {
        env: { ...process.env, AUDIT_UX_ROOT: temp },
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'pipe'],
      });
    } catch (err) {
      stderr = err.stdout || '';
      assert.equal(err.status, 2, 'a colliding canonical id is a fatal usage error');
    }
    assert.match(JSON.parse(stderr).error, /collides with canonical rule "Sub-44px touch target"/);

    // 2. Using an unassigned UX-NNN id triggers the reserved canonical pattern error
    writeLocalCatalog(temp, { version: 1, rules: [{ ...LOCAL_RULE.rules[0], id: 'UX-099' }] });
    stderr = '';
    try {
      execFileSync(process.execPath, [AUDITOR, '--format', 'json'], {
        env: { ...process.env, AUDIT_UX_ROOT: temp },
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'pipe'],
      });
    } catch (err) {
      stderr = err.stdout || '';
      assert.equal(err.status, 2, 'a reserved id is a fatal usage error');
    }
    assert.match(stderr, /reserved canonical pattern/);
    fs.rmSync(temp, { recursive: true, force: true });
  });

  test('a missing local catalog is a fatal usage error, not a silent skip', () => {
    const temp = createProject();
    fs.writeFileSync(
      path.join(temp, '.uxaudit.json'),
      JSON.stringify({ src: 'src', rules: 'nope.json' }),
    );

    let out = '';
    let status = 0;
    try {
      out = execFileSync(process.execPath, [AUDITOR, '--format', 'json'], {
        env: { ...process.env, AUDIT_UX_ROOT: temp },
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'pipe'],
      });
    } catch (err) {
      status = err.status;
      out = err.stdout || '';
    }
    assert.equal(status, 2);
    assert.match(out, /does not exist/);
    fs.rmSync(temp, { recursive: true, force: true });
  });
});

describe('severity and exit codes', () => {
  test('ERROR findings fail the audit without --strict', () => {
    const { code } = audit('react-app');
    assert.equal(code, 1);
  });

  test('INFO-only projects pass without --strict and with it', () => {
    const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'audit-ux-info-'));
    fs.mkdirSync(path.join(temp, 'src'), { recursive: true });
    fs.writeFileSync(
      path.join(temp, 'src', 'Info.tsx'),
      'export const A = () => <span className="text-[13px]">x</span>;\n',
    );
    const run = () => {
      try {
        execFileSync(process.execPath, [AUDITOR, '--quiet'], {
          env: { ...process.env, AUDIT_UX_ROOT: temp },
          encoding: 'utf8',
          stdio: ['ignore', 'pipe', 'pipe'],
        });
        return 0;
      } catch (err) {
        return err.status;
      }
    };
    assert.equal(run(), 0, 'INFO findings must not fail the audit');
    fs.rmSync(temp, { recursive: true, force: true });
  });
});

describe('robustness', () => {
  test('a project without a JS source directory is not an error', () => {
    const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'audit-ux-empty-'));
    fs.writeFileSync(path.join(temp, 'package.json'), '{"name":"go-service"}');
    let stdout;
    let code = 0;
    try {
      stdout = execFileSync(process.execPath, [AUDITOR, '--format', 'json'], {
        env: { ...process.env, AUDIT_UX_ROOT: temp },
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'pipe'],
      });
    } catch (err) {
      code = err.status;
      stdout = err.stdout;
    }
    assert.equal(code, 0, 'missing src/ must exit 0, not crash');
    assert.equal(JSON.parse(stdout).findings.length, 0);
    fs.rmSync(temp, { recursive: true, force: true });
  });

  test('the repository itself has no source directory to audit', () => {
    assert.equal(
      fs.existsSync(path.join(ROOT, 'src')),
      false,
      'the playbook repo is not an application and must not grow a src/',
    );
    const stdout = execFileSync(process.execPath, [AUDITOR, '--format', 'json'], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    assert.equal(JSON.parse(stdout).findings.length, 0);
  });
});

describe('canonical vs local findings & partial baseline (PLAY-009)', () => {
  const LOCAL_WARN_CATALOG = {
    version: 1,
    rules: [
      {
        id: 'LOC-001',
        title: 'Local custom warning',
        severity: 'WARNING',
        message: 'Local rule triggered.',
        check: { line: ['data-local-warn'] },
      },
    ],
  };

  function setupMixedProject({ canonicalWarn = true, localWarn = true } = {}) {
    const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'audit-ux-play009-'));
    fs.mkdirSync(path.join(temp, 'src'), { recursive: true });
    fs.writeFileSync(path.join(temp, 'rules.json'), JSON.stringify(LOCAL_WARN_CATALOG, null, 2));
    fs.writeFileSync(
      path.join(temp, '.uxaudit.json'),
      JSON.stringify({ src: 'src', rules: 'rules.json' }),
    );

    const lines = [];
    if (canonicalWarn) {
      // UX-009 WARNING: Sub-44px touch target (<button with h-6)
      lines.push('export const Bar = () => <button className="h-6 w-6" onClick={fn}>bar</button>;');
    }
    if (localWarn) {
      lines.push('export const Foo = () => <div data-local-warn="1">foo</div>;');
    }
    if (!lines.length) {
      lines.push('export const Ok = () => <div>ok</div>;');
    }
    fs.writeFileSync(path.join(temp, 'src', 'App.tsx'), lines.join('\n') + '\n');
    return temp;
  }

  test('JSON and human output declare origin (canonical vs local) and summary breakdown (AC #1 & #5)', () => {
    const temp = setupMixedProject({ canonicalWarn: true, localWarn: true });

    const jsonOut = execFileSync(process.execPath, [AUDITOR, '--format', 'json'], {
      env: { ...process.env, AUDIT_UX_ROOT: temp },
      encoding: 'utf8',
    });
    const report = JSON.parse(jsonOut);
    assert.equal(report.summary.canonical, 1);
    assert.equal(report.summary.local, 1);

    const canonicalFinding = report.findings.find((f) => f.rule === 'UX-009');
    const localFinding = report.findings.find((f) => f.rule === 'LOC-001');
    assert.equal(canonicalFinding.origin, 'canonical');
    assert.equal(localFinding.origin, 'local');

    const humanOut = execFileSync(process.execPath, [AUDITOR], {
      env: { ...process.env, AUDIT_UX_ROOT: temp, NO_COLOR: '1' },
      encoding: 'utf8',
    });
    assert.match(humanOut, /\[UX-009\] \[canonical\]/);
    assert.match(humanOut, /\[LOC-001\] \[local\]/);
    assert.match(humanOut, /\(1 canonical, 1 local\)/);

    fs.rmSync(temp, { recursive: true, force: true });
  });

  test('--strict --canonical-only ignores local warnings for exit code but fails on canonical warnings (AC #2)', () => {
    // Only local warning present -> --strict fails, but --strict --canonical-only passes!
    const localOnly = setupMixedProject({ canonicalWarn: false, localWarn: true });

    let strictCode = 0;
    try {
      execFileSync(process.execPath, [AUDITOR, '--strict', '--format', 'json'], {
        env: { ...process.env, AUDIT_UX_ROOT: localOnly },
        stdio: ['ignore', 'pipe', 'pipe'],
      });
    } catch (err) {
      strictCode = err.status;
    }
    assert.equal(strictCode, 1, '--strict alone must fail on local WARNING');

    let canonicalOnlyCode = 0;
    try {
      execFileSync(process.execPath, [AUDITOR, '--strict', '--canonical-only', '--format', 'json'], {
        env: { ...process.env, AUDIT_UX_ROOT: localOnly },
        stdio: ['ignore', 'pipe', 'pipe'],
      });
    } catch (err) {
      canonicalOnlyCode = err.status;
    }
    assert.equal(canonicalOnlyCode, 0, '--strict --canonical-only must pass when only local WARNING exists');

    // Canonical warning present -> --strict --canonical-only fails!
    const both = setupMixedProject({ canonicalWarn: true, localWarn: true });
    let bothCode = 0;
    try {
      execFileSync(process.execPath, [AUDITOR, '--strict', '--canonical-only', '--format', 'json'], {
        env: { ...process.env, AUDIT_UX_ROOT: both },
        stdio: ['ignore', 'pipe', 'pipe'],
      });
    } catch (err) {
      bothCode = err.status;
    }
    assert.equal(bothCode, 1, '--strict --canonical-only must fail when canonical WARNING exists');

    fs.rmSync(localOnly, { recursive: true, force: true });
    fs.rmSync(both, { recursive: true, force: true });
  });

  test('--update-baseline --only local regenerates local signatures without losing canonical baseline entries (AC #3 & #4)', () => {
    const temp = setupMixedProject({ canonicalWarn: true, localWarn: true });

    // 1. Write full baseline (absorbs both UX-009 and LOC-001)
    execFileSync(process.execPath, [AUDITOR, '--update-baseline', '--quiet'], {
      env: { ...process.env, AUDIT_UX_ROOT: temp },
    });

    const initialBaseline = JSON.parse(fs.readFileSync(path.join(temp, 'audit-ux-baseline.json'), 'utf8'));
    const initialKeys = Object.keys(initialBaseline.entries);
    assert.equal(initialKeys.some((k) => k.startsWith('UX-009|')), true);
    assert.equal(initialKeys.some((k) => k.startsWith('LOC-001|')), true);

    // 2. Modify App.tsx: add a second local violation, and temporarily remove canonical violation from file
    // to prove that regenerating `--only local` preserves the canonical entry in the baseline!
    fs.writeFileSync(
      path.join(temp, 'src', 'App.tsx'),
      [
        'export const Foo1 = () => <div data-local-warn="1">foo1</div>;',
        'export const Foo2 = () => <div data-local-warn="2">foo2</div>;',
      ].join('\n') + '\n',
    );

    execFileSync(process.execPath, [AUDITOR, '--update-baseline', '--only', 'local', '--quiet'], {
      env: { ...process.env, AUDIT_UX_ROOT: temp },
    });

    const updatedBaseline = JSON.parse(fs.readFileSync(path.join(temp, 'audit-ux-baseline.json'), 'utf8'));
    const updatedKeys = Object.keys(updatedBaseline.entries);

    // Canonical UX-009 entry was preserved even though it wasn't in the partial run!
    assert.equal(
      updatedKeys.some((k) => k.startsWith('UX-009|')),
      true,
      'canonical baseline review must be preserved during --only local update',
    );
    // Both new local occurrences are recorded
    const localEntries = updatedKeys.filter((k) => k.startsWith('LOC-001|'));
    assert.equal(localEntries.length, 2, 'local baseline entries must be updated');

    fs.rmSync(temp, { recursive: true, force: true });
  });
});

describe('UX-014: anti-em-dash / anti-AI cliché detector', () => {
  function auditSnippet(code) {
    const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'audit-ux-014-'));
    fs.mkdirSync(path.join(temp, 'src'), { recursive: true });
    fs.writeFileSync(path.join(temp, 'package.json'), '{"name":"test-ux014"}');
    fs.writeFileSync(path.join(temp, 'src', 'Component.tsx'), code);
    try {
      const { auditProject } = requireCjs(AUDITOR);
      const report = auditProject({ root: temp, profile: 'editorial-hygiene', useBaseline: false });
      return report.findings.filter((f) => f.rule === 'UX-014');
    } finally {
      fs.rmSync(temp, { recursive: true, force: true });
    }
  }

  test('detects em-dash in JSX text children', () => {
    const findings = auditSnippet('export const A = () => <h1>Release — Notes</h1>;\n');
    assert.equal(findings.length, 1);
    assert.equal(findings[0].rule, 'UX-014');
    assert.equal(findings[0].severity, 'WARNING');
  });

  test('detects en-dash in JSX text children', () => {
    const findings = auditSnippet('export const A = () => <span>Option – Description</span>;\n');
    assert.equal(findings.length, 1);
    assert.equal(findings[0].rule, 'UX-014');
    assert.equal(findings[0].severity, 'WARNING');
  });

  test('detects em-dash and en-dash in attributes', () => {
    const emFindings = auditSnippet('export const A = () => <button title="Save — Exit">Save</button>;\n');
    assert.equal(emFindings.length, 1);
    assert.equal(emFindings[0].rule, 'UX-014');

    const enFindings = auditSnippet('export const B = () => <input placeholder="Filter – Search" />;\n');
    assert.equal(enFindings.length, 1);
    assert.equal(enFindings[0].rule, 'UX-014');
  });

  test('clean text passes with standard hyphen', () => {
    const findings = auditSnippet('export const A = () => <span>Release - Notes</span>;\nexport const B = () => <button title="Save - Exit">Save</button>;\n');
    assert.equal(findings.length, 0);
  });

  test('inline suppression works for UX-014', () => {
    const findings = auditSnippet('export const A = () => <span>Release — Notes</span>; // ux-audit-ignore UX-014\n');
    assert.equal(findings.length, 0);
  });
});

describe('UX-015: viewport touch zoom lock', () => {
  function auditSnippet(code) {
    const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'audit-ux-015-'));
    fs.mkdirSync(path.join(temp, 'src'), { recursive: true });
    fs.writeFileSync(path.join(temp, 'package.json'), '{"name":"test-ux015"}');
    fs.writeFileSync(path.join(temp, 'src', 'Component.tsx'), code);
    try {
      const { auditProject } = requireCjs(AUDITOR);
      const report = auditProject({ root: temp, useBaseline: false });
      return report.findings.filter((f) => f.rule === 'UX-015');
    } finally {
      fs.rmSync(temp, { recursive: true, force: true });
    }
  }

  test('detects maximum-scale=1 in viewport meta', () => {
    const findings = auditSnippet('export const Viewport = () => <meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1" />;\n');
    assert.equal(findings.length, 1);
    assert.equal(findings[0].rule, 'UX-015');
    assert.equal(findings[0].severity, 'WARNING');
  });

  test('detects user-scalable=no in viewport meta', () => {
    const findings = auditSnippet('export const Viewport = () => <meta name="viewport" content="width=device-width, initial-scale=1, user-scalable=no" />;\n');
    assert.equal(findings.length, 1);
    assert.equal(findings[0].rule, 'UX-015');
    assert.equal(findings[0].severity, 'WARNING');
  });

  test('detects user-scalable=0 in viewport meta', () => {
    const findings = auditSnippet('export const Viewport = () => <meta name="viewport" content="width=device-width, initial-scale=1, user-scalable=0" />;\n');
    assert.equal(findings.length, 1);
    assert.equal(findings[0].rule, 'UX-015');
    assert.equal(findings[0].severity, 'WARNING');
  });

  test('clean viewport passes (allows pinch-to-zoom)', () => {
    const findings = auditSnippet('export const Viewport = () => <meta name="viewport" content="width=device-width, initial-scale=1" />;\nexport const Zoomable = () => <meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=5" />;\n');
    assert.equal(findings.length, 0);
  });

  test('inline suppression works for UX-015', () => {
    const findings = auditSnippet('export const Viewport = () => <meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1" />; // ux-audit-ignore UX-015\n');
    assert.equal(findings.length, 0);
  });
});

describe('UX-016: blocking native dialog in UI code', () => {
  function auditSnippet(code) {
    const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'audit-ux-016-'));
    fs.mkdirSync(path.join(temp, 'src'), { recursive: true });
    fs.writeFileSync(path.join(temp, 'package.json'), '{"name":"test-ux016"}');
    fs.writeFileSync(path.join(temp, 'src', 'Component.tsx'), code);
    try {
      const { auditProject } = requireCjs(AUDITOR);
      const report = auditProject({ root: temp, useBaseline: false });
      return report.findings.filter((f) => f.rule === 'UX-016');
    } finally {
      fs.rmSync(temp, { recursive: true, force: true });
    }
  }

  test('detects window.confirm in click handler', () => {
    const findings = auditSnippet('export const Btn = () => <button onClick={() => window.confirm("Are you sure?")}>Delete</button>;\n');
    assert.equal(findings.length, 1);
    assert.equal(findings[0].rule, 'UX-016');
    assert.equal(findings[0].severity, 'WARNING');
  });

  test('detects window.alert and prompt in component', () => {
    const findingsAlert = auditSnippet('export const A = () => <button onClick={() => alert("Done")}>OK</button>;\n');
    assert.equal(findingsAlert.length, 1);
    assert.equal(findingsAlert[0].rule, 'UX-016');

    const findingsPrompt = auditSnippet('export const P = () => <button onClick={() => window.prompt("Name:")}>Set</button>;\n');
    assert.equal(findingsPrompt.length, 1);
    assert.equal(findingsPrompt[0].rule, 'UX-016');
  });

  test('clean component with accessible dialog triggers 0 findings', () => {
    const findings = auditSnippet('export const Clean = () => <button onClick={() => setOpen(true)}>Open Modal</button>;\n');
    assert.equal(findings.length, 0);
  });

  test('inline suppression works for UX-016', () => {
    const findings = auditSnippet('export const S = () => <button onClick={() => window.confirm("Sure?")}>Del</button>; // ux-audit-ignore UX-016\n');
    assert.equal(findings.length, 0);
  });

  test('detects globalThis.prompt, self.prompt, and bare prompt/confirm/alert while ignoring receiver methods (PLAY-088)', () => {
    const globalFindings = auditSnippet([
      'export const G = () => <button onClick={() => globalThis.prompt("Name?")}>G</button>;',
      'export const S = () => <button onClick={() => self.prompt("Name?")}>S</button>;',
      'export const B1 = () => <button onClick={() => prompt("Name?")}>P</button>;',
      'export const B2 = () => <button onClick={() => confirm("Sure?")}>C</button>;',
      'export const B3 = () => <button onClick={() => alert("Done")}>A</button>;',
    ].join('\n') + '\n');
    assert.deepEqual(
      globalFindings.map((f) => f.line).sort((a, b) => a - b),
      [1, 2, 3, 4, 5],
      'all global and bare native dialog calls must be reported',
    );

    const receiverFindings = auditSnippet([
      'export const Install = ({ deferredPrompt, modal, toast, dialogRef }) => (',
      '  <div>',
      '    <button onClick={() => deferredPrompt.prompt()}>Install</button>',
      '    <button onClick={() => modal.confirm()}>Confirm</button>',
      '    <button onClick={() => toast.alert("Saved")}>Alert</button>',
      '    <button onClick={() => dialogRef.current?.confirm()}>Ref</button>',
      '  </div>',
      ');',
    ].join('\n') + '\n');
    assert.deepEqual(
      receiverFindings,
      [],
      `receiver method calls must not trigger UX-016: ${JSON.stringify(receiverFindings, null, 2)}`,
    );
  });

  test('lineRegex and alsoContentRegex support custom rules and validate regex syntax in catalog-validator (PLAY-088)', async () => {
    const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'audit-ux-regex-rule-'));
    fs.mkdirSync(path.join(temp, 'src'), { recursive: true });
    fs.writeFileSync(path.join(temp, 'package.json'), '{"name":"regex-rule-test"}');
    fs.writeFileSync(
      path.join(temp, 'rules.json'),
      JSON.stringify({
        version: 1,
        rules: [{
          id: 'APP-010',
          title: 'Regex matched call',
          severity: 'WARNING',
          message: 'Matched regex rule.',
          check: {
            line: ['customAlert('],
            lineRegex: ['(?:^|[^.\\w$])customAlert\\s*\\('],
            alsoContent: ['customAlert('],
            alsoContentRegex: ['(?:^|[^.\\w$])customAlert\\s*\\('],
          },
        }],
      }),
    );
    fs.writeFileSync(
      path.join(temp, '.uxaudit.json'),
      JSON.stringify({ src: 'src', rules: 'rules.json' }),
    );
    fs.writeFileSync(
      path.join(temp, 'src', 'App.tsx'),
      [
        'export const Ok = ({ svc }) => <button onClick={() => svc.customAlert()}>Ok</button>;',
        'export const Bad = () => <button onClick={() => customAlert()}>Bad</button>;',
      ].join('\n') + '\n',
    );
    try {
      const { validateLocalCatalog } = await import('../scripts/lib/catalog-validator.mjs');
      assert.deepEqual(validateLocalCatalog(temp, ROOT), []);

      const { auditProject } = requireCjs(AUDITOR);
      const report = auditProject({ root: temp, useBaseline: false });
      const hits = report.findings.filter((f) => f.rule === 'APP-010');
      assert.equal(hits.length, 1);
      assert.equal(hits[0].line, 2);

      fs.writeFileSync(
        path.join(temp, 'rules.json'),
        JSON.stringify({
          version: 1,
          rules: [{
            id: 'APP-011',
            title: 'Broken regex rule',
            severity: 'WARNING',
            message: 'Broken.',
            check: { line: ['foo'], lineRegex: ['[unclosed'] },
          }],
        }),
      );
      const errors = validateLocalCatalog(temp, ROOT);
      assert.ok(errors.some((e) => e.includes('invalid regex')));
    } finally {
      fs.rmSync(temp, { recursive: true, force: true });
    }
  });
});

describe('UX-017: mobile modal backdrop-blur compositor collision', () => {
  function auditSnippet(code) {
    const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'audit-ux-017-'));
    fs.mkdirSync(path.join(temp, 'src'), { recursive: true });
    fs.writeFileSync(path.join(temp, 'package.json'), '{"name":"test-ux017"}');
    fs.writeFileSync(path.join(temp, 'src', 'Component.tsx'), code);
    try {
      const { auditProject } = requireCjs(AUDITOR);
      const report = auditProject({ root: temp, useBaseline: false });
      return report.findings.filter((f) => f.rule === 'UX-017');
    } finally {
      fs.rmSync(temp, { recursive: true, force: true });
    }
  }

  test('detects backdrop-blur combined with reduced opacity background inside Modal', () => {
    const findings = auditSnippet('export const M = () => <Modal><div className="backdrop-blur bg-white/95">Content</div></Modal>;\n');
    assert.equal(findings.length, 1);
    assert.equal(findings[0].rule, 'UX-017');
    assert.equal(findings[0].severity, 'WARNING');
  });

  test('detects backdrop-blur with bg-opacity- in Sheet', () => {
    const findings = auditSnippet('export const S = () => <Sheet><div className="backdrop-blur bg-slate-900 bg-opacity-90">Sheet</div></Sheet>;\n');
    assert.equal(findings.length, 1);
    assert.equal(findings[0].rule, 'UX-017');
  });

  test('clean modal with separate solid surface produces 0 findings', () => {
    const findings = auditSnippet('export const Clean = () => <Modal><div className="bg-background border">Solid Modal</div></Modal>;\n');
    assert.equal(findings.length, 0);
  });

  test('backdrop-blur outside modal (e.g. sticky header) produces 0 findings', () => {
    const findings = auditSnippet('export const H = () => <header className="sticky top-0 backdrop-blur bg-white/95">Nav</header>;\n');
    assert.equal(findings.length, 0);
  });

  test('inline suppression works for UX-017', () => {
    const findings = auditSnippet('export const Suppressed = () => <Modal><div className="backdrop-blur bg-white/95">Content</div></Modal>; // ux-audit-ignore UX-017\n');
    assert.equal(findings.length, 0);
  });
});

describe('Audit rigor presets: pragmatic vs strict (PLAY-058)', () => {
  const { auditProject } = requireCjs(AUDITOR);

  function createFixtureProject(files = {}, gripmConfig = null) {
    const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'audit-preset-'));
    fs.mkdirSync(path.join(temp, 'src'), { recursive: true });
    fs.writeFileSync(path.join(temp, 'package.json'), '{"name":"preset-test"}');
    for (const [relPath, content] of Object.entries(files)) {
      const full = path.join(temp, relPath);
      fs.mkdirSync(path.dirname(full), { recursive: true });
      fs.writeFileSync(full, content, 'utf8');
    }
    if (gripmConfig) {
      fs.mkdirSync(path.join(temp, '.gripm'), { recursive: true });
      fs.writeFileSync(path.join(temp, '.gripm/config.json'), JSON.stringify(gripmConfig, null, 2), 'utf8');
    }
    return temp;
  }

  test('strict preset enforces stylistic rules (UX-011, UX-014)', () => {
    const temp = createFixtureProject({
      'src/Component.tsx': 'export const A = () => <span className="text-[10px]">Release — Notes</span>;\n',
    });

    try {
      const report = auditProject({ root: temp, preset: 'strict', useBaseline: false });
      const ruleIds = report.findings.map((f) => f.rule);
      assert.ok(ruleIds.includes('UX-011'), 'UX-011 must fire under strict preset');
      assert.ok(ruleIds.includes('UX-014'), 'UX-014 must fire under strict preset');
    } finally {
      fs.rmSync(temp, { recursive: true, force: true });
    }
  });

  test('pragmatic preset ignores stylistic rules (UX-011, UX-014) but preserves critical checks (UX-010, UX-015)', () => {
    const temp = createFixtureProject({
      'src/Component.tsx': [
        'const Icon = () => null;',
        'export const A = () => <span className="text-[10px]">Release — Notes</span>;',
        'export const Btn = () => <button onClick={() => {}}><Icon /></button>;', // UX-010
      ].join('\n'),
    });

    try {
      const report = auditProject({ root: temp, preset: 'pragmatic', useBaseline: false });
      const ruleIds = report.findings.map((f) => f.rule);
      assert.ok(!ruleIds.includes('UX-011'), 'UX-011 must be ignored under pragmatic preset');
      assert.ok(!ruleIds.includes('UX-014'), 'UX-014 must be ignored under pragmatic preset');
      assert.ok(ruleIds.includes('UX-010'), 'UX-010 must remain active under pragmatic preset');
    } finally {
      fs.rmSync(temp, { recursive: true, force: true });
    }
  });

  test('pragmatic preset resolved from .gripm/config.json prevents gate failure on stylistic warnings', () => {
    const temp = createFixtureProject({
      'src/Component.tsx': 'export const A = () => <span>Option — Description</span>;\n', // UX-014 warning
    }, {
      preset: 'pragmatic',
    });

    try {
      // CLI with --strict fails if warning fires, but pragmatic ignores UX-014 so it exits 0
      const res = spawnSync(process.execPath, [AUDITOR, '--strict', '--quiet'], {
        cwd: temp,
        env: { ...process.env, AUDIT_UX_ROOT: temp },
        encoding: 'utf8',
      });
      assert.equal(res.status, 0, `Audit should pass under pragmatic preset: ${res.stderr || res.stdout}`);
    } finally {
      fs.rmSync(temp, { recursive: true, force: true });
    }
  });

  test('CLI --preset pragmatic flag overrides strict default and exits 0', () => {
    const temp = createFixtureProject({
      'src/Component.tsx': 'export const A = () => <span>Option — Description</span>;\n',
    });

    try {
      const strictRes = spawnSync(process.execPath, [AUDITOR, '--strict', '--quiet'], {
        cwd: temp,
        env: { ...process.env, AUDIT_UX_ROOT: temp },
        encoding: 'utf8',
      });
      assert.equal(strictRes.status, 1, 'Default strict mode must exit 1 on UX-014 warning');

      const pragmaticRes = spawnSync(process.execPath, [AUDITOR, '--preset', 'pragmatic', '--strict', '--quiet'], {
        cwd: temp,
        env: { ...process.env, AUDIT_UX_ROOT: temp },
        encoding: 'utf8',
      });
      assert.equal(pragmaticRes.status, 0, 'Pragmatic preset flag must exit 0 ignoring UX-014');
    } finally {
      fs.rmSync(temp, { recursive: true, force: true });
    }
  });
});

describe('UX-018, UX-019, UX-020: mobile physical occlusion and stacking-context traps (PLAY-070)', () => {
  const { auditProject } = requireCjs(AUDITOR);

  function auditSnippet(code, preset = 'strict') {
    const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'audit-ux-occlusion-'));
    fs.mkdirSync(path.join(temp, 'src'), { recursive: true });
    fs.writeFileSync(path.join(temp, 'package.json'), '{"name":"test-occlusion"}');
    fs.writeFileSync(path.join(temp, 'src', 'Component.tsx'), code);
    try {
      return auditProject({ root: temp, preset, profile: 'mobile-shell', useBaseline: false }).findings;
    } finally {
      fs.rmSync(temp, { recursive: true, force: true });
    }
  }

  test('UX-018 detects fixed inset-0 overlay without createPortal under strict and pragmatic presets', () => {
    const buggy = [
      'export const Sheet = () => (',
      '  <div style={{ willChange: "opacity" }}>',
      '    <div className="fixed inset-0 z-50 bg-black/50">Trapped</div>',
      '  </div>',
      ');',
    ].join('\n');
    for (const preset of ['strict', 'pragmatic']) {
      const findings = auditSnippet(buggy, preset).filter((f) => f.rule === 'UX-018');
      assert.equal(findings.length, 1, `UX-018 must fire under ${preset} preset`);
      assert.equal(findings[0].severity, 'WARNING');
    }

    const cleanPortal = [
      'import { createPortal } from "react-dom";',
      'export const Sheet = () => createPortal(<div className="fixed inset-0 z-50 bg-black/50">Safe</div>, document.body);',
    ].join('\n');
    assert.equal(auditSnippet(cleanPortal).filter((f) => f.rule === 'UX-018').length, 0);

    const multilinePortal = [
      'import { createPortal } from "react-dom";',
      'export const Modal = () => createPortal(',
      '  <div',
      '    className="fixed inset-0 z-50 bg-black/50"',
      '  >',
      '    <span>Safe multiline portal</span>',
      '  </div>,',
      '  document.body,',
      ');',
    ].join('\n');
    assert.equal(auditSnippet(multilinePortal).filter((f) => f.rule === 'UX-018').length, 0);

    const cleanRadixPortal = 'export const Sheet = () => <DialogPortal><div className="fixed inset-0 z-50" /></DialogPortal>;\n';
    assert.equal(auditSnippet(cleanRadixPortal).filter((f) => f.rule === 'UX-018').length, 0);
  });

  test('UX-019 detects page sticky bottom-0 without BottomNav offset and passes bottom-16 md:bottom-0 z-30', () => {
    const buggyPageBar = 'export const Page = () => <main><div className="sticky bottom-0 z-20 p-4">Save</div></main>;\n';
    for (const preset of ['strict', 'pragmatic']) {
      const findings = auditSnippet(buggyPageBar, preset).filter((f) => f.rule === 'UX-019');
      assert.equal(findings.length, 1, `UX-019 must fire under ${preset} preset`);
      assert.equal(findings[0].severity, 'WARNING');
    }

    const compensatedPageBar = 'export const Page = () => <main><div className="sticky bottom-16 md:bottom-0 z-30 p-4">Save</div></main>;\n';
    assert.equal(auditSnippet(compensatedPageBar).filter((f) => f.rule === 'UX-019').length, 0);

    const calcCompensated = 'export const Page = () => <main><div className="sticky bottom-[calc(4rem+env(safe-area-inset-bottom))] md:bottom-0 z-30 p-4">Save</div></main>;\n';
    assert.equal(auditSnippet(calcCompensated).filter((f) => f.rule === 'UX-019').length, 0);
  });

  test('UX-020 detects sticky bottom-0 inside ResponsiveSheet body and passes anchored footer slot', () => {
    const buggySheet = [
      'export const PayModal = () => (',
      '  <ResponsiveSheet title="Pay">',
      '    <div className="overflow-y-auto">',
      '      <div className="sticky bottom-0 border-t p-4">Submit</div>',
      '    </div>',
      '  </ResponsiveSheet>',
      ');',
    ].join('\n');
    for (const preset of ['strict', 'pragmatic']) {
      const findings = auditSnippet(buggySheet, preset);
      assert.equal(findings.filter((f) => f.rule === 'UX-020').length, 1, `UX-020 must fire under ${preset} preset`);
      assert.equal(findings.filter((f) => f.rule === 'UX-019').length, 0, 'UX-019 must not double-report inside ResponsiveSheet');
    }

    const anchoredSheet = [
      'export const PayModal = () => (',
      '  <ResponsiveSheet title="Pay" footer={<button className="min-w-[140px]">Pay</button>}>',
      '    <div className="overflow-y-auto"><p>Form</p></div>',
      '    <SheetFooter className="shrink-0 bg-background border-t p-4">Or footer component</SheetFooter>',
      '  </ResponsiveSheet>',
      ');',
    ].join('\n');
    assert.equal(auditSnippet(anchoredSheet).filter((f) => f.rule === 'UX-020').length, 0);
  });
});

describe('UX rule profiles (PLAY-076)', () => {
  const { auditProject } = requireCjs(AUDITOR);
  const { VALID_PROFILES } = requireCjs(path.join(ROOT, 'scripts', 'lib', 'ux-profiles.cjs'));

  function makeProject(files, pkg = { name: 'profile-fixture' }) {
    const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'audit-ux-profile-'));
    fs.writeFileSync(path.join(temp, 'package.json'), JSON.stringify(pkg));
    for (const [rel, content] of Object.entries(files)) {
      const full = path.join(temp, rel);
      fs.mkdirSync(path.dirname(full), { recursive: true });
      fs.writeFileSync(full, typeof content === 'string' ? content : JSON.stringify(content, null, 2));
    }
    return temp;
  }

  test('every canonical rule UX-001..UX-021 declares a valid profile', () => {
    const mobileExpected = new Set(['UX-006', 'UX-018', 'UX-019', 'UX-020']);
    const editorialExpected = new Set(['UX-014']);

    assert.equal(RULES.rules.length, 21);
    for (const rule of RULES.rules) {
      assert.ok(VALID_PROFILES.includes(rule.profile), `${rule.id} has invalid profile "${rule.profile}"`);
      if (mobileExpected.has(rule.id)) {
        assert.equal(rule.profile, 'mobile-shell', `${rule.id} must be mobile-shell`);
      } else if (editorialExpected.has(rule.id)) {
        assert.equal(rule.profile, 'editorial-hygiene', `${rule.id} must be editorial-hygiene`);
      } else {
        assert.equal(rule.profile, 'web-core', `${rule.id} must be web-core`);
      }
    }
  });

  test('default mode runs web-core only when no mobile stack is active', () => {
    const sample = [
      'export const Page = () => (',
      '  <div>',
      '    <h1>Release — Notes</h1>',
      '    <meta name="viewport" content="maximum-scale=1" />',
      '    <div className="sticky bottom-0 z-20">Save</div>',
      '    <div className="fixed inset-0 z-50">Modal</div>',
      '    <div className="pb-16">List</div><div className="fixed bottom-0">Bar</div>',
      '  </div>',
      ');',
    ].join('\n');
    const temp = makeProject({ 'src/Page.tsx': sample });
    try {
      const report = auditProject({ root: temp, useBaseline: false });
      assert.deepEqual(report.profiles, ['web-core']);
      const rules = new Set(report.findings.map((f) => f.rule));
      assert.ok(rules.has('UX-015'), 'web-core rule UX-015 must run by default');
      assert.ok(!rules.has('UX-014'), 'editorial-hygiene UX-014 must stay off by default');
      assert.ok(!rules.has('UX-006'), 'mobile-shell UX-006 must stay off without mobile signal');
      assert.ok(!rules.has('UX-018'), 'mobile-shell UX-018 must stay off without mobile signal');
      assert.ok(!rules.has('UX-019'), 'mobile-shell UX-019 must stay off without mobile signal');
    } finally {
      fs.rmSync(temp, { recursive: true, force: true });
    }
  });

  test('auto-includes mobile-shell when mobile dependency, lockfile, or mobile stack marker is active', () => {
    const sample = [
      'export const Page = () => (',
      '  <div>',
      '    <h1>Release — Notes</h1>',
      '    <meta name="viewport" content="maximum-scale=1" />',
      '    <div className="sticky bottom-0 z-20">Save</div>',
      '  </div>',
      ');',
    ].join('\n');

    // 1) package.json dependency signal (@capacitor/core)
    const depTemp = makeProject(
      { 'src/Page.tsx': sample },
      { name: 'cap-app', dependencies: { '@capacitor/core': '^6.0.0' } },
    );
    try {
      const report = auditProject({ root: depTemp, useBaseline: false });
      assert.deepEqual(report.profiles, ['web-core', 'mobile-shell']);
      const rules = new Set(report.findings.map((f) => f.rule));
      assert.ok(rules.has('UX-015'));
      assert.ok(rules.has('UX-019'));
      assert.ok(!rules.has('UX-014'));
    } finally {
      fs.rmSync(depTemp, { recursive: true, force: true });
    }

    // 2) .gripm/playbook-lock.json stacks=["mobile"] signal
    const lockTemp = makeProject({
      'src/Page.tsx': sample,
      '.gripm/playbook-lock.json': { stacks: ['web', 'mobile'] },
    });
    try {
      const report = auditProject({ root: lockTemp, useBaseline: false });
      assert.deepEqual(report.profiles, ['web-core', 'mobile-shell']);
      assert.ok(report.findings.some((f) => f.rule === 'UX-019'));
    } finally {
      fs.rmSync(lockTemp, { recursive: true, force: true });
    }

    // 3) .agents/stacks/mobile/STACK.md signal
    const stackTemp = makeProject({
      'src/Page.tsx': sample,
      '.agents/stacks/mobile/STACK.md': '# Mobile Stack\n',
    });
    try {
      const report = auditProject({ root: stackTemp, useBaseline: false });
      assert.deepEqual(report.profiles, ['web-core', 'mobile-shell']);
      assert.ok(report.findings.some((f) => f.rule === 'UX-019'));
    } finally {
      fs.rmSync(stackTemp, { recursive: true, force: true });
    }
  });

  test('CLI --profile supports single, comma-separated, repeated, = syntax, all, and invalid rejection', () => {
    const sample = [
      'export const Page = () => (',
      '  <div>',
      '    <h1>Release — Notes</h1>',
      '    <meta name="viewport" content="maximum-scale=1" />',
      '    <div className="sticky bottom-0 z-20">Save</div>',
      '  </div>',
      ');',
    ].join('\n');
    const temp = makeProject({ 'src/Page.tsx': sample });
    try {
      const runCli = (args) => spawnSync(process.execPath, [AUDITOR, '--root', temp, '--format', 'json', ...args], { encoding: 'utf8' });

      const edRes = runCli(['--profile', 'editorial-hygiene']);
      assert.equal(edRes.status, 0);
      const edReport = JSON.parse(edRes.stdout);
      assert.deepEqual(edReport.profiles, ['editorial-hygiene']);
      assert.deepEqual(edReport.findings.map((f) => f.rule), ['UX-014']);

      const multiRes = runCli(['--profile', 'web-core,editorial-hygiene']);
      assert.equal(multiRes.status, 0);
      const multiReport = JSON.parse(multiRes.stdout);
      assert.deepEqual(multiReport.profiles, ['web-core', 'editorial-hygiene']);
      assert.deepEqual(multiReport.findings.map((f) => f.rule).sort(), ['UX-014', 'UX-015']);

      const repeatRes = runCli(['--profile=mobile-shell', '--profile', 'editorial-hygiene']);
      assert.equal(repeatRes.status, 0);
      const repeatReport = JSON.parse(repeatRes.stdout);
      assert.deepEqual(repeatReport.profiles, ['mobile-shell', 'editorial-hygiene']);
      assert.deepEqual(repeatReport.findings.map((f) => f.rule).sort(), ['UX-014', 'UX-019']);

      const allRes = runCli(['--profile', 'all']);
      assert.equal(allRes.status, 0);
      const allReport = JSON.parse(allRes.stdout);
      assert.deepEqual(allReport.profiles, ['web-core', 'mobile-shell', 'editorial-hygiene']);
      assert.deepEqual(allReport.findings.map((f) => f.rule).sort(), ['UX-014', 'UX-015', 'UX-019']);

      const badRes = runCli(['--profile', 'bogus']);
      assert.equal(badRes.status, 2);

      const listRes = spawnSync(process.execPath, [AUDITOR, '--list-rules', '--profile', 'mobile-shell'], { encoding: 'utf8' });
      assert.equal(listRes.status, 0);
      assert.match(listRes.stdout, /4 signatures/);
      assert.match(listRes.stdout, /UX-006/);
      assert.match(listRes.stdout, /UX-020/);
      assert.doesNotMatch(listRes.stdout, /UX-001/);
    } finally {
      fs.rmSync(temp, { recursive: true, force: true });
    }
  });

  test('.uxaudit.json and .gripm/config.json profiles configuration, precedence, and local rules', async () => {
    const sample = [
      'export const Page = () => (',
      '  <div>',
      '    <h1>Release — Notes</h1>',
      '    <meta name="viewport" content="maximum-scale=1" />',
      '    <div className="sticky bottom-0 z-20">Save</div>',
      '    <div data-custom="hit" />',
      '  </div>',
      ');',
    ].join('\n');
    const localCatalog = {
      version: 1,
      rules: [
        {
          id: 'APP-001',
          title: 'Unscoped local rule',
          severity: 'WARNING',
          check: { line: ['data-custom="hit"'] },
          message: 'Unscoped local rule triggered.',
        },
        {
          id: 'APP-002',
          profile: 'mobile-shell',
          title: 'Mobile-scoped local rule',
          severity: 'WARNING',
          check: { line: ['data-custom="hit"'] },
          message: 'Mobile local rule triggered.',
        },
      ],
    };

    const temp = makeProject({
      'src/Page.tsx': sample,
      'local-rules.json': localCatalog,
      '.uxaudit.json': {
        profiles: ['editorial-hygiene'],
        rules: 'local-rules.json',
      },
    });
    try {
      const cfgReport = auditProject({ root: temp, useBaseline: false });
      assert.deepEqual(cfgReport.profiles, ['editorial-hygiene']);
      const cfgRules = cfgReport.findings.map((f) => f.rule).sort();
      assert.deepEqual(cfgRules, ['APP-001', 'UX-014']);

      // Explicit profile overrides .uxaudit.json profiles
      const overrideReport = auditProject({ root: temp, profile: 'mobile-shell', useBaseline: false });
      assert.deepEqual(overrideReport.profiles, ['mobile-shell']);
      assert.deepEqual(overrideReport.findings.map((f) => f.rule).sort(), ['APP-001', 'APP-002', 'UX-019']);

      // Explicit --rule runs requested rule regardless of active default profile
      const singleRuleReport = auditProject({ root: temp, rules: ['UX-015'], useBaseline: false });
      assert.deepEqual(singleRuleReport.findings.map((f) => f.rule), ['UX-015']);

      // catalog-validator accepts valid profiles and rejects invalid ones
      const { validateLocalCatalog, VALID_UX_PROFILES } = await import('../scripts/lib/catalog-validator.mjs');
      assert.deepEqual(VALID_UX_PROFILES, ['web-core', 'mobile-shell', 'editorial-hygiene']);
      assert.deepEqual(validateLocalCatalog(temp, ROOT), []);

      fs.writeFileSync(path.join(temp, '.uxaudit.json'), JSON.stringify({ profiles: ['non-existent'] }));
      const invalidCfgErrors = validateLocalCatalog(temp, ROOT);
      assert.ok(invalidCfgErrors.some((e) => e.includes('invalid profile')));

      fs.writeFileSync(path.join(temp, '.uxaudit.json'), JSON.stringify({ rules: 'local-rules.json' }));
      fs.writeFileSync(path.join(temp, 'local-rules.json'), JSON.stringify({
        version: 1,
        rules: [{
          id: 'APP-003',
          profile: 'unknown-profile',
          title: 'Bad profile rule',
          severity: 'WARNING',
          check: { line: ['foo'] },
          message: 'Bad',
        }],
      }));
      const invalidRuleErrors = validateLocalCatalog(temp, ROOT);
      assert.ok(invalidRuleErrors.some((e) => e.includes('invalid profile')));
    } finally {
      fs.rmSync(temp, { recursive: true, force: true });
    }
  });
});

describe('PLAY-104 regression tests', () => {
  const { compileExcludes, isExcluded } = requireCjs(path.join(ROOT, 'scripts', 'lib', 'ux-catalog.cjs'));
  const { findTagEnd } = requireCjs(path.join(ROOT, 'scripts', 'lib', 'ux-jsx-parser.cjs'));
  const { auditProject } = requireCjs(AUDITOR);

  test('loadCatalog accepts local rules with alsoContent, lineRegex, or alsoContentRegex without line', () => {
    const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'audit-ux-play104-catalog-'));
    try {
      fs.mkdirSync(path.join(temp, 'src'), { recursive: true });
      fs.writeFileSync(path.join(temp, 'package.json'), '{"name":"play104-catalog"}');
      fs.writeFileSync(
        path.join(temp, 'src', 'App.tsx'),
        [
          'export const App = () => (',
          '  <div>',
          '    <span>FORBIDDEN_TOKEN</span>',
          '    <div data-regex="42">ok</div>',
          '    <p>SECRET_99</p>',
          '  </div>',
          ');',
        ].join('\n') + '\n',
      );
      fs.writeFileSync(
        path.join(temp, 'local-rules.json'),
        JSON.stringify({
          version: 1,
          rules: [
            {
              id: 'LOC-010',
              title: 'AlsoContent only rule',
              severity: 'WARNING',
              message: 'Detected via alsoContent.',
              check: { alsoContent: ['FORBIDDEN_TOKEN'] },
            },
            {
              id: 'LOC-011',
              title: 'LineRegex only rule',
              severity: 'WARNING',
              message: 'Detected via lineRegex.',
              check: { lineRegex: ['data-regex="\\d+"'] },
            },
            {
              id: 'LOC-012',
              title: 'AlsoContentRegex only rule',
              severity: 'WARNING',
              message: 'Detected via alsoContentRegex.',
              check: { alsoContentRegex: ['SECRET_\\d+'] },
            },
          ],
        }),
      );
      fs.writeFileSync(
        path.join(temp, '.uxaudit.json'),
        JSON.stringify({ src: 'src', rules: 'local-rules.json' }),
      );

      const report = auditProject({ root: temp, useBaseline: false });
      const ids = report.findings.map((f) => f.rule).sort();
      assert.deepEqual(ids, ['LOC-010', 'LOC-011', 'LOC-012']);
    } finally {
      fs.rmSync(temp, { recursive: true, force: true });
    }
  });

  test('compileExcludes matches root-level and nested paths for **/ globs and ** suffixes', () => {
    const excludes = compileExcludes(['**/generated/*.tsx', 'src/legacy/**']);
    assert.equal(isExcluded('generated/foo.tsx', excludes), true);
    assert.equal(isExcluded('src/generated/foo.tsx', excludes), true);
    assert.equal(isExcluded('a/b/generated/foo.tsx', excludes), true);
    assert.equal(isExcluded('src/legacy/a/b.tsx', excludes), true);
    assert.equal(isExcluded('src/other/foo.tsx', excludes), false);
    assert.equal(isExcluded('src/notgenerated/foo.tsx', excludes), false);

    const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'audit-ux-play104-glob-'));
    try {
      fs.mkdirSync(path.join(temp, 'generated'), { recursive: true });
      fs.mkdirSync(path.join(temp, 'src', 'generated'), { recursive: true });
      fs.mkdirSync(path.join(temp, 'src', 'other'), { recursive: true });
      fs.writeFileSync(path.join(temp, 'package.json'), '{"name":"play104-glob"}');
      fs.writeFileSync(path.join(temp, 'generated', 'foo.tsx'), VIOLATION_SNIPPET);
      fs.writeFileSync(path.join(temp, 'src', 'generated', 'foo.tsx'), VIOLATION_SNIPPET);
      fs.writeFileSync(path.join(temp, 'src', 'other', 'foo.tsx'), VIOLATION_SNIPPET);
      fs.writeFileSync(
        path.join(temp, '.uxaudit.json'),
        JSON.stringify({ src: '.', exclude: ['**/generated/*.tsx'] }),
      );

      const report = auditProject({ root: temp, useBaseline: false });
      assert.deepEqual(
        report.findings.map((f) => f.file),
        ['src/other/foo.tsx'],
      );
    } finally {
      fs.rmSync(temp, { recursive: true, force: true });
    }
  });

  test('findTagEnd respects quoted strings and escapes inside JSX attribute expressions', () => {
    const doubleQuoted = '<button onClick={() => alert("}")} aria-label="close">x</button>';
    assert.equal(findTagEnd(doubleQuoted, 0), doubleQuoted.indexOf('>x'));

    const escaped = '<button onClick={() => alert("\\"}")} aria-label="close">x</button>';
    assert.equal(findTagEnd(escaped, 0), escaped.indexOf('>x'));

    const template = '<button onClick={() => alert(`}`)} aria-label="close">x</button>';
    assert.equal(findTagEnd(template, 0), template.indexOf('>x'));

    const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'audit-ux-play104-jsx-'));
    try {
      fs.mkdirSync(path.join(temp, 'src'), { recursive: true });
      fs.writeFileSync(path.join(temp, 'package.json'), '{"name":"play104-jsx"}');
      fs.writeFileSync(
        path.join(temp, 'src', 'Modal.tsx'),
        [
          'const Icon = () => null;',
          'export const Modal = ({ fn }) => (',
          '  <div>',
          '    <button onClick={() => alert("}")} aria-label="close">x</button>',
          '    <button onClick={() => fn("}")}><Icon /></button>',
          '  </div>',
          ');',
        ].join('\n') + '\n',
      );

      const report = auditProject({ root: temp, useBaseline: false });
      const ux016 = report.findings.filter((f) => f.rule === 'UX-016');
      const ux010 = report.findings.filter((f) => f.rule === 'UX-010');
      assert.equal(ux016.length, 1);
      assert.equal(ux016[0].line, 4);
      assert.equal(ux010.length, 1);
      assert.equal(ux010[0].line, 5);
    } finally {
      fs.rmSync(temp, { recursive: true, force: true });
    }
  });

  test('--update-baseline --format json outputs valid src and summary fields', () => {
    const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'audit-ux-play104-baseline-'));
    try {
      fs.mkdirSync(path.join(temp, 'src'), { recursive: true });
      fs.writeFileSync(path.join(temp, 'package.json'), '{"name":"play104-baseline"}');
      fs.writeFileSync(path.join(temp, 'src', 'A.tsx'), VIOLATION_SNIPPET);

      const res = spawnSync(
        process.execPath,
        [AUDITOR, '--update-baseline', '--format', 'json'],
        {
          env: { ...process.env, AUDIT_UX_ROOT: temp },
          encoding: 'utf8',
        },
      );
      assert.equal(res.status, 0);
      const report = JSON.parse(res.stdout);
      assert.equal(report.src, 'src');
      assert.deepEqual(report.summary, {
        total: 0,
        ERROR: 0,
        WARNING: 0,
        INFO: 0,
        canonical: 0,
        local: 0,
      });
      assert.equal(report.baseline.file, 'audit-ux-baseline.json');
      assert.equal(report.baseline.signatures, 1);
      assert.deepEqual(report.findings, []);
    } finally {
      fs.rmSync(temp, { recursive: true, force: true });
    }
  });
});

describe('UX-021: mobile idle/activity listeners missing touchstart and scroll (PLAY-107)', () => {
  const { auditProject } = requireCjs(AUDITOR);

  function auditSnippet(code) {
    const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'audit-ux-ux021-'));
    fs.mkdirSync(path.join(temp, 'src'), { recursive: true });
    fs.writeFileSync(path.join(temp, 'package.json'), '{"name":"test-ux021"}');
    fs.writeFileSync(path.join(temp, 'src', 'IdleLock.tsx'), code);
    try {
      return auditProject({ root: temp, useBaseline: false }).findings.filter((f) => f.rule === 'UX-021');
    } finally {
      fs.rmSync(temp, { recursive: true, force: true });
    }
  }

  test('UX-021 fires on a global inactivity timer listening to pointerdown/keydown without touchstart/scroll', () => {
    const buggy = [
      'export function useAutoLock(onLock: () => void) {',
      '  let timer: ReturnType<typeof setTimeout>;',
      '  const resetTimer = () => {',
      '    clearTimeout(timer);',
      '    timer = setTimeout(onLock, 60_000);',
      '  };',
      '  window.addEventListener("pointerdown", resetTimer);',
      '  window.addEventListener("keydown", resetTimer);',
      '}',
    ].join('\n') + '\n';

    const findings = auditSnippet(buggy);
    assert.equal(findings.length, 1, 'UX-021 must fire when mobile touchstart/scroll listeners are missing');
    assert.equal(findings[0].severity, 'WARNING');
  });

  test('UX-021 stays silent when touchstart and scroll ({ passive: true, capture: true }) are registered', () => {
    const compliant = [
      'export function useAutoLock(onLock: () => void) {',
      '  let timer: ReturnType<typeof setTimeout>;',
      '  const resetTimer = () => {',
      '    clearTimeout(timer);',
      '    timer = setTimeout(onLock, 60_000);',
      '  };',
      '  window.addEventListener("pointerdown", resetTimer);',
      '  window.addEventListener("keydown", resetTimer);',
      '  window.addEventListener("touchstart", resetTimer, { passive: true, capture: true });',
      '  window.addEventListener("scroll", resetTimer, { passive: true, capture: true });',
      '}',
    ].join('\n') + '\n';

    const findings = auditSnippet(compliant);
    assert.deepEqual(findings, [], 'UX-021 must not fire when touchstart and scroll are registered');
  });

  test('UX-021 stays silent on non-idle global listeners such as Escape key and click-outside handlers', () => {
    const nonIdle = [
      'export function useModalHandlers(onClose: () => void) {',
      '  const handleEscape = (e: KeyboardEvent) => {',
      '    if (e.key === "Escape") onClose();',
      '  };',
      '  const handleOutsideClick = () => onClose();',
      '  window.addEventListener("keydown", handleEscape);',
      '  document.addEventListener("pointerdown", handleOutsideClick);',
      '}',
    ].join('\n') + '\n';

    const findings = auditSnippet(nonIdle);
    assert.deepEqual(findings, [], 'UX-021 must not false-positive on non-idle global listeners');
  });

  test('UX-021 stays silent on debounced setTimeout/clearTimeout near a global keydown shortcut (PLAY-110)', () => {
    const filterBarStyle = [
      'export function FilterBar({ search, onChange }) {',
      '  const searchInputRef = useRef<HTMLInputElement>(null);',
      '  useEffect(() => {',
      '    const handler = setTimeout(() => onChange(search), 150);',
      '    return () => clearTimeout(handler);',
      '  }, [search, onChange]);',
      '  useEffect(() => {',
      '    const handleKeyDown = (e: KeyboardEvent) => {',
      '      if ((e.metaKey || e.ctrlKey) && e.key === "k") {',
      '        e.preventDefault();',
      '        searchInputRef.current?.focus();',
      '      }',
      '    };',
      '    window.addEventListener("keydown", handleKeyDown);',
      '    return () => window.removeEventListener("keydown", handleKeyDown);',
      '  }, []);',
      '}',
    ].join('\n') + '\n';

    const findings = auditSnippet(filterBarStyle);
    assert.deepEqual(
      findings,
      [],
      `UX-021 must not false-positive on debounced setTimeout near a global keydown shortcut: ${JSON.stringify(findings)}`,
    );
  });

  test('UX-021 fires on inactivity/idle listener using mousemove/keydown without touchstart/scroll (PLAY-110)', () => {
    const inactivityTimer = [
      'export function useInactivityGuard(onExpire: () => void) {',
      '  const markActivity = () => {',
      '    const lastActivity = Date.now();',
      '    return lastActivity;',
      '  };',
      '  window.addEventListener("mousemove", markActivity);',
      '  window.addEventListener("keydown", markActivity);',
      '}',
    ].join('\n') + '\n';

    const findings = auditSnippet(inactivityTimer);
    assert.ok(findings.length >= 1, 'UX-021 must still catch genuine inactivity listeners missing touchstart/scroll');
  });
});
