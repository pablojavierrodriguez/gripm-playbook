/**
 * scripts/lib/anti-slop.mjs
 *
 * Deterministic anti-slop inspection for type evasions and anti-patterns.
 * Scans git diff for chained casts (as unknown as / as any as) in production code files.
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { spawnSync } from 'node:child_process';
import { createDiagnostic, formatDiagnosticText } from './error-catalog.mjs';

export const TYPE_EVASION_REGEX = /\bas\s+(?:unknown|any)\s+as\b/;
export const TEST_SKIP_OR_ONLY_REGEX = /\.(?:skip|only)\s*\(|\b(?:xit|xdescribe|xtest|fit|fdescribe)\s*\(|\b(?:test|it)\.todo\s*\(/;
const TEST_ASSERTION_REGEX = /\b(?:assert(?:\.[a-zA-Z_$][\w$]*)?|expect)\s*\(/g;
const CODE_EXTENSIONS = new Set(['.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs']);

export function isTestOrFixturePath(filePath) {
  if (!filePath) return false;
  const norm = `/${filePath.replace(/\\/g, '/').replace(/^\/+/, '').toLowerCase()}`;
  return (
    norm.includes('/tests/') ||
    norm.includes('/test/') ||
    norm.includes('/__tests__/') ||
    norm.includes('/fixtures/') ||
    norm.includes('.test.') ||
    norm.includes('.spec.')
  );
}

export function isTestFilePath(filePath) {
  if (!filePath) return false;
  const ext = path.extname(filePath).toLowerCase();
  if (!CODE_EXTENSIONS.has(ext)) return false;
  const norm = `/${filePath.replace(/\\/g, '/').replace(/^\/+/, '').toLowerCase()}`;
  if (norm.includes('/fixtures/')) return false;
  return (
    norm.includes('/tests/') ||
    norm.includes('/test/') ||
    norm.includes('/__tests__/') ||
    norm.includes('.test.') ||
    norm.includes('.spec.') ||
    /\/scripts\/(?:test|verify)-[^/]+$/.test(norm)
  );
}

export function isInspectableCodePath(filePath) {
  if (!filePath) return false;
  const ext = path.extname(filePath).toLowerCase();
  return CODE_EXTENSIONS.has(ext) && !isTestOrFixturePath(filePath);
}

export function stripStringsAndComments(line) {
  const trimmed = line.trimStart();
  if (trimmed.startsWith('//') || trimmed.startsWith('/*') || trimmed.startsWith('*')) {
    return '';
  }
  let out = '';
  let quote = null;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    const next = line[i + 1];
    if (quote) {
      if (ch === '\\') { i += 1; continue; }
      if (ch === quote) quote = null;
      continue;
    }
    if (ch === '/' && next === '/') break;
    if (ch === '/' && next === '*') {
      const end = line.indexOf('*/', i + 2);
      if (end === -1) break;
      i = end + 1;
      continue;
    }
    if (ch === "'" || ch === '"' || ch === '`') {
      quote = ch;
      out += '""';
      continue;
    }
    out += ch;
  }
  return out;
}

function countAssertions(codeLine) {
  const matches = codeLine.match(TEST_ASSERTION_REGEX);
  return matches ? matches.length : 0;
}

function parseDiffHeaderPath(line) {
  const rest = line.slice('diff --git '.length);
  const quoted = rest.match(/^"a\/((?:[^"\\]|\\.)+)"\s+"b\/((?:[^"\\]|\\.)+)"$/);
  if (quoted) return quoted[2];
  const sepIdx = rest.lastIndexOf(' b/');
  if (sepIdx !== -1) return rest.slice(sepIdx + 3);
  const parts = line.split(' ');
  return parts[3] ? parts[3].replace(/^b\//, '') : null;
}

function parsePlusHeaderPath(line) {
  if (line === '+++ /dev/null') return null;
  if (line.startsWith('+++ "b/') && line.endsWith('"')) {
    return line.slice('+++ "b/'.length, -1);
  }
  if (line.startsWith('+++ b/')) {
    return line.slice('+++ b/'.length).replace(/\t.*$/, '');
  }
  return undefined;
}

export function inspectDiffStructured(diffText) {
  const diagnostics = [];
  if (!diffText || !diffText.trim()) return diagnostics;

  let currentFile = null;
  let currentLine = 0;
  let oldLine = 0;
  let testRemoved = 0;
  let testAdded = 0;
  let firstRemovedLine = null;

  const flushTestAssertions = () => {
    if (currentFile && isTestFilePath(currentFile) && testRemoved > testAdded) {
      diagnostics.push(
        createDiagnostic(
          'SLOP-005',
          `anti-slop: net test assertion removal in ${currentFile} (removed ${testRemoved}, added ${testAdded}). Deleting assertions to force a green build is prohibited.`,
          { file: currentFile, line: firstRemovedLine },
        ),
      );
    }
    testRemoved = 0;
    testAdded = 0;
    firstRemovedLine = null;
  };

  for (const rawLine of diffText.split('\n')) {
    const line = rawLine.replace(/\r$/, '');
    if (line.startsWith('diff --git ')) {
      flushTestAssertions();
      currentFile = parseDiffHeaderPath(line);
      currentLine = 0;
      oldLine = 0;
      continue;
    }
    if (line.startsWith('+++ ')) {
      const parsed = parsePlusHeaderPath(line);
      if (parsed !== undefined) currentFile = parsed;
      continue;
    }
    const hunk = line.match(/^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@/);
    if (hunk) {
      oldLine = Number(hunk[1]);
      currentLine = Number(hunk[2]);
      continue;
    }
    if (!currentFile) continue;

    if (isInspectableCodePath(currentFile)) {
      if (line.startsWith('+') && !line.startsWith('+++')) {
        const match = line.slice(1).match(TYPE_EVASION_REGEX);
        if (match) {
          diagnostics.push(
            createDiagnostic(
              'SLOP-001',
              `anti-slop: type evasion "${match[0]}" detected in ${currentFile}. Chained casts through unknown/any violate type safety invariants.`,
              { file: currentFile, line: currentLine > 0 ? currentLine : null },
            ),
          );
        }
        if (currentLine > 0) currentLine += 1;
      } else if (line.startsWith(' ') && currentLine > 0) {
        currentLine += 1;
      }
      continue;
    }

    if (!isTestFilePath(currentFile)) continue;

    if (line.startsWith('+') && !line.startsWith('+++')) {
      const code = stripStringsAndComments(line.slice(1));
      const skipMatch = code.match(TEST_SKIP_OR_ONLY_REGEX);
      if (skipMatch) {
        diagnostics.push(
          createDiagnostic(
            'SLOP-004',
            `anti-slop: test skip/focus directive "${skipMatch[0].trim()}" introduced in ${currentFile}.`,
            { file: currentFile, line: currentLine > 0 ? currentLine : null },
          ),
        );
      }
      testAdded += countAssertions(code);
      if (currentLine > 0) currentLine += 1;
    } else if (line.startsWith('-') && !line.startsWith('---')) {
      const removedHere = countAssertions(stripStringsAndComments(line.slice(1)));
      if (removedHere > 0) {
        testRemoved += removedHere;
        if (firstRemovedLine === null && oldLine > 0) firstRemovedLine = oldLine;
      }
      if (oldLine > 0) oldLine += 1;
    } else if (line.startsWith(' ')) {
      if (currentLine > 0) currentLine += 1;
      if (oldLine > 0) oldLine += 1;
    }
  }
  flushTestAssertions();
  return diagnostics;
}

export function inspectDiffText(diffText) {
  return inspectDiffStructured(diffText).map((d) => `[${d.code}] ${d.message}`);
}

export function checkDiffAntiSlop(projectRoot) {
  const failures = [];
  const diagnostics = [];
  const warnings = [];

  try {
    const gitRes = spawnSync('git', ['diff', 'HEAD'], {
      cwd: projectRoot,
      encoding: 'utf8',
      timeout: 15000,
    });

    if (gitRes.error || gitRes.status !== 0) {
      return { passed: true, failures, diagnostics, warnings };
    }

    const found = inspectDiffStructured(gitRes.stdout || '');
    diagnostics.push(...found);
    failures.push(...found.map((d) => `[${d.code}] ${d.message}`));
  } catch (err) {
    warnings.push(`anti-slop: git diff inspection skipped (${err.message})`);
  }

  return {
    passed: failures.length === 0,
    failures,
    diagnostics,
    warnings,
  };
}

function gitOutput(projectRoot, args) {
  const result = spawnSync('git', args, {
    cwd: projectRoot,
    encoding: 'utf8',
    timeout: 15000,
    maxBuffer: 10 * 1024 * 1024,
  });

  if (result.error || result.status !== 0) {
    return {
      ok: false,
      error: result.error?.message || (result.stderr || '').trim() || `git exited with ${result.status}`,
    };
  }

  return { ok: true, output: result.stdout || '' };
}

function fileExistsInRef(projectRoot, ref, file) {
  return gitOutput(projectRoot, ['cat-file', '-e', `${ref}:${file}`]).ok;
}

function getChangedFiles(projectRoot, baseRef = null) {
  const compareRef = baseRef || 'HEAD';
  const hasCompareRef = gitOutput(projectRoot, ['rev-parse', '--verify', '--quiet', `${compareRef}^{commit}`]).ok;
  const untracked = gitOutput(projectRoot, ['ls-files', '--others', '--exclude-standard', '-z']);
  if (!untracked.ok) return { files: null, untracked: new Set(), hasHead: hasCompareRef, error: untracked.error };

  const untrackedFiles = new Set(untracked.output.split('\0').filter(Boolean).map((file) => file.replace(/\\/g, '/')));

  if (!hasCompareRef) {
    if (baseRef) {
      return { files: null, untracked: new Set(), hasHead: false, error: `invalid git base ref "${baseRef}"` };
    }
    const staged = gitOutput(projectRoot, ['diff', '--cached', '--name-only', '-z', '--diff-filter=ACMRTUXB', '--']);
    const unstaged = gitOutput(projectRoot, ['diff', '--name-only', '-z', '--diff-filter=ACMRTUXB', '--']);
    if (!staged.ok && !unstaged.ok) {
      return { files: null, untracked: new Set(), hasHead: false, error: staged.error || unstaged.error };
    }
    const stagedFiles = staged.ok ? staged.output.split('\0').filter(Boolean) : [];
    const unstagedFiles = unstaged.ok ? unstaged.output.split('\0').filter(Boolean) : [];
    const newFiles = new Set([...stagedFiles, ...unstagedFiles, ...untrackedFiles].map((file) => file.replace(/\\/g, '/')));
    return { files: newFiles, untracked: newFiles, hasHead: false, error: null };
  }

  const tracked = gitOutput(projectRoot, ['diff', '--name-only', '-z', '--diff-filter=ACMRTUXB', compareRef, '--']);
  if (!tracked.ok) return { files: null, untracked: new Set(), hasHead: true, error: tracked.error };

  const trackedFiles = tracked.output.split('\0').filter(Boolean);
  const files = new Set([...trackedFiles, ...untrackedFiles].map((file) => file.replace(/\\/g, '/')));
  return { files, untracked: untrackedFiles, hasHead: true, error: null };
}

function countLines(content) {
  const lines = content.replace(/\r\n/g, '\n').split('\n');
  return lines.length > 0 && lines[lines.length - 1] === '' ? lines.length - 1 : lines.length;
}

function getAddedLineNumbers(projectRoot, file, isUntracked, baseRef = null) {
  const compareRef = baseRef || 'HEAD';
  if (isUntracked || !fileExistsInRef(projectRoot, compareRef, file)) {
    const fullPath = path.join(projectRoot, file);
    if (!fs.existsSync(fullPath)) return { lines: new Set(), error: null };
    return {
      lines: new Set(Array.from({ length: countLines(fs.readFileSync(fullPath, 'utf8')) }, (_, index) => index + 1)),
      error: null,
    };
  }

  const diff = gitOutput(projectRoot, ['diff', '--unified=0', '--no-ext-diff', compareRef, '--', file]);
  if (!diff.ok) return { lines: null, error: diff.error };

  const addedLines = new Set();
  let newLine = 0;
  for (const line of diff.output.split('\n')) {
    const hunk = line.match(/^@@ -\d+(?:,\d+)? \+(\d+)(?:,(\d+))? @@/);
    if (hunk) {
      newLine = Number(hunk[1]);
      continue;
    }
    if (line.startsWith('+++') || line.startsWith('---') || line.startsWith('\\')) continue;
    if (line.startsWith('+')) {
      addedLines.add(newLine);
      newLine += 1;
    } else if (line.startsWith(' ')) {
      newLine += 1;
    }
  }
  return { lines: addedLines, error: null };
}

function getBaselineLineCount(projectRoot, file, isUntracked, baseRef = null) {
  if (isUntracked) return 0;
  const compareRef = baseRef || 'HEAD';
  if (!fileExistsInRef(projectRoot, compareRef, file)) return 0;
  const baseline = gitOutput(projectRoot, ['show', `${compareRef}:${file}`]);
  return baseline.ok ? countLines(baseline.output) : null;
}

export async function checkStructuralHealth(projectRoot, options = {}) {
  const failures = [];
  const warnings = [];

  const root = path.resolve(projectRoot || process.cwd());
  const scriptDir = path.dirname(fileURLToPath(import.meta.url));
  const candidates = [
    path.join(root, 'scripts', 'audit-engine.mjs'),
    path.resolve(scriptDir, '..', 'audit-engine.mjs'),
  ];
  const enginePath = candidates.find((p) => fs.existsSync(p));
  if (!enginePath) {
    return { passed: true, failures, warnings };
  }

  let scanCodebase;
  try {
    const mod = await import(pathToFileURL(enginePath).href);
    scanCodebase = mod.scanCodebase;
  } catch (err) {
    warnings.push(`structural health: failed to load audit engine (${err.message})`);
    return { passed: true, failures, warnings };
  }

  if (typeof scanCodebase !== 'function') {
    return { passed: true, failures, warnings };
  }

  const maxLines = options.maxLines || 1000;
  const report = await scanCodebase(root, { maxLines });

  const criticalLocViolations = (report?.loc?.violations || []).filter(
    (v) => v.status === 'error' || v.lines >= maxLines,
  );
  const criticalSuppressions = (report?.quality?.suppressions || []).filter(
    (s) => s.type !== 'console.log',
  );

  const strict = Boolean(options.strict);
  const baseRef = options.baseRef || null;
  const baselineLineCounts = new Map();
  let blockingLocViolations = criticalLocViolations;
  let blockingSuppressions = criticalSuppressions;

  if (!strict) {
    const changes = getChangedFiles(root, baseRef);
    if (!changes.files) {
      if (criticalLocViolations.length || criticalSuppressions.length) {
        warnings.push(`Structural baseline unavailable (${changes.error}); repository-wide findings remain advisory in normal mode.`);
      }
      blockingLocViolations = [];
      blockingSuppressions = [];
    } else {
      blockingLocViolations = criticalLocViolations.filter((violation) => {
        if (!changes.files.has(violation.file)) return false;
        const baselineLines = getBaselineLineCount(root, violation.file, changes.untracked.has(violation.file), baseRef);
        baselineLineCounts.set(violation.file, baselineLines);
        if (baselineLines === null) {
          warnings.push(`Structural baseline unavailable for ${violation.file}; its LOC finding remains advisory in normal mode.`);
          return false;
        }
        return baselineLines < maxLines || violation.lines > baselineLines;
      });

      const addedLinesByFile = new Map();
      for (const file of changes.files) {
        const addedResult = getAddedLineNumbers(root, file, changes.untracked.has(file), baseRef);
        if (addedResult.error) {
          warnings.push(`Structural diff unavailable for ${file} (${addedResult.error}); new suppressions remain advisory in normal mode.`);
        } else if (addedResult.lines) {
          addedLinesByFile.set(file, addedResult.lines);
        }
      }
      blockingSuppressions = criticalSuppressions.filter(
        (suppression) => addedLinesByFile.get(suppression.file)?.has(suppression.line),
      );

      const existingLocCount = criticalLocViolations.length - blockingLocViolations.length;
      const existingSuppressionCount = criticalSuppressions.length - blockingSuppressions.length;
      if (existingLocCount || existingSuppressionCount) {
        warnings.push(
          `Structural baseline: ${existingLocCount} existing LOC violation(s), ${existingSuppressionCount} existing suppression(s); advisory in normal mode.`,
        );
      }
    }
  }

  const locCount = blockingLocViolations.length;
  const suppCount = blockingSuppressions.length;
  const diagnostics = [];

  if (locCount > 0 || suppCount > 0) {
    if (options.force) {
      warnings.push(
        `Structural health bypassed (--force): ${locCount} blocking LOC violation(s), ${suppCount} blocking suppression(s) skipped by PO authority.`,
      );
    } else {
      for (const v of blockingLocViolations) {
        const baselineLines = strict ? null : baselineLineCounts.get(v.file);
        const reason = strict
          ? `has ${v.lines} LOC, exceeding the ${maxLines}-line hard ceiling`
          : baselineLines !== null && baselineLines >= maxLines
            ? `grew from ${baselineLines} to ${v.lines} LOC while exceeding the ${maxLines}-line hard ceiling`
            : `newly exceeds the ${maxLines}-line hard ceiling with ${v.lines} LOC`;
        const diag = createDiagnostic('SLOP-003', `file budget: "${v.file}" ${reason}`, { file: v.file });
        diagnostics.push(diag);
        failures.push(formatDiagnosticText({ ...diag, file: null }));
      }
      for (const s of blockingSuppressions) {
        const finding = strict ? 'detected' : 'introduced';
        const diag = createDiagnostic(
          'SLOP-002',
          `anti-slop: quality suppression "${s.type}" ${finding} in ${s.file}:${s.line}`,
          { file: s.file, line: s.line },
        );
        diagnostics.push(diag);
        failures.push(`[${diag.code}] ${diag.message}`);
      }
    }
  }

  return {
    passed: failures.length === 0,
    failures,
    diagnostics,
    warnings,
  };
}
