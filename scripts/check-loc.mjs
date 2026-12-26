#!/usr/bin/env node

/**
 * scripts/check-loc.mjs
 *
 * Mechanical checker for file line budgets and modularity (PLAY-025).
 * Enforces the non-negotiable rule established in PLAY-024:
 *   - Hard Ceiling (< 1000 LOC): Any source file >= 1000 LOC fails the gate (exit 1).
 *   - Soft Warning (500 - 999 LOC): Files approaching the limit receive an advisory warning.
 *
 * Agnostic: Inspects source code files across languages, respecting .gitignore,
 * .locignore, and configured exclusions.
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export const DEFAULT_MAX_LINES = 1000;
export const DEFAULT_WARN_LINES = 500;

export const DEFAULT_EXTENSIONS = new Set([
  '.js', '.mjs', '.cjs',
  '.ts', '.tsx', '.jsx',
  '.py', '.go', '.rs', '.rb', '.php',
  '.java', '.c', '.cpp', '.h', '.hpp',
  '.cs', '.swift', '.kt',
  '.sh', '.bash', '.ps1',
  '.sql', '.graphql', '.proto'
]);

export const DEFAULT_IGNORED_DIRS = new Set([
  'node_modules',
  'dist',
  'build',
  'out',
  'bin',
  '.next',
  '.nuxt',
  '.turbo',
  '.svelte-kit',
  'coverage',
  '.git',
  '.vscode',
  '.idea',
  '.playbook-backups',
  '.gripm',
  '.agents',
  'docs',
  'tests',
  '__tests__',
  'fixtures'
]);

export const CANDIDATE_SRC_DIRS = [
  'src',
  'app',
  'lib',
  'domain',
  'packages',
  'client',
  'frontend'
];

export function parseIgnoreLines(lines) {
  return lines
    .map((line) => line.trim())
    .filter((line) => line && !line.startsWith('#'))
    .map((pattern) => {
      const isDirOnly = pattern.endsWith('/');
      const clean = pattern.replace(/\/$/, '');
      const escaped = clean
        .replace(/[.+^${}()|[\]\\]/g, '\\$&')
        .replace(/\*/g, '.*')
        .replace(/\?/g, '.');
      return { pattern: clean, isDirOnly, regex: new RegExp(`(?:^|/)${escaped}(?:/|$)`) };
    });
}

export function parseIgnoreFile(filePath) {
  if (!fs.existsSync(filePath)) return [];
  try {
    const content = fs.readFileSync(filePath, 'utf8');
    return parseIgnoreLines(content.split(/\r?\n/));
  } catch {
    return [];
  }
}

export function isIgnored(relPath, isDir, ignoreRules, ignoredDirs = DEFAULT_IGNORED_DIRS) {
  const norm = relPath.replace(/\\/g, '/');
  const parts = norm.split('/');

  for (const part of parts) {
    if (ignoredDirs.has(part)) return true;
  }

  const dirPart = isDir ? norm : parts.slice(0, -1).join('/');

  for (const rule of ignoreRules) {
    if (rule.isDirOnly) {
      if (isDir && rule.regex.test(norm)) return true;
      if (!isDir && dirPart && (rule.regex.test(dirPart) || parts.slice(0, -1).some((p) => rule.regex.test(p)))) {
        return true;
      }
    } else {
      if (rule.regex.test(norm)) return true;
    }
  }

  return false;
}

export function countFileLines(filePath) {
  try {
    const content = fs.readFileSync(filePath, 'utf8');
    if (!content) return 0;
    const lines = content.replace(/\r\n/g, '\n').split('\n');
    if (lines.length > 0 && lines[lines.length - 1] === '') {
      return lines.length - 1;
    }
    return lines.length;
  } catch {
    return 0;
  }
}

export function checkFileBudget(options = {}) {
  const explicitRoot = options.root || options.cwd || null;
  let root = path.resolve(explicitRoot || options.path || process.cwd());
  let srcTarget = options.src || null;

  if (!srcTarget && options.path) {
    const candidatePath = path.resolve(explicitRoot || process.cwd(), options.path);
    if (fs.existsSync(candidatePath) && fs.statSync(candidatePath).isFile()) {
      root = explicitRoot ? path.resolve(explicitRoot) : path.dirname(candidatePath);
      srcTarget = candidatePath;
    }
  } else if (srcTarget && !explicitRoot) {
    const candidateSrc = path.resolve(process.cwd(), srcTarget);
    if (path.isAbsolute(srcTarget) && fs.existsSync(candidateSrc) && fs.statSync(candidateSrc).isFile()) {
      root = path.dirname(candidateSrc);
    }
  }

  const maxLines = Number(options.maxLines ?? options.max ?? DEFAULT_MAX_LINES);
  const warnLines = Number(options.warnLines ?? options.warn ?? DEFAULT_WARN_LINES);
  const customExts = options.extensions ? new Set(options.extensions) : DEFAULT_EXTENSIONS;
  const customIgnoredDirs = options.ignoredDirs ? new Set(options.ignoredDirs) : DEFAULT_IGNORED_DIRS;

  // Aggregate ignore rules from .gitignore, .locignore (.gripm/locignore fallback) and custom excludes
  const gitignoreRules = parseIgnoreFile(path.join(root, '.gitignore'));
  const gripmLocignoreNoDot = path.join(root, '.gripm', 'locignore');
  const gripmLocignoreDot = path.join(root, '.gripm', '.locignore');
  const rootLocignore = path.join(root, '.locignore');
  const locignorePath = fs.existsSync(gripmLocignoreNoDot)
    ? gripmLocignoreNoDot
    : fs.existsSync(gripmLocignoreDot)
      ? gripmLocignoreDot
      : rootLocignore;
  const locignoreRules = parseIgnoreFile(locignorePath);
  const extraExcludes = Array.isArray(options.exclude)
    ? parseIgnoreLines(options.exclude)
    : options.exclude
    ? parseIgnoreLines([options.exclude])
    : [];

  const combinedRules = [...gitignoreRules, ...locignoreRules, ...extraExcludes];

  const violations = [];
  const warnings = [];
  let scanned = 0;

  function walk(currentDir) {
    let entries = [];
    try {
      entries = fs.readdirSync(currentDir, { withFileTypes: true });
    } catch {
      return;
    }

    for (const entry of entries) {
      const full = path.join(currentDir, entry.name);
      const rel = path.relative(root, full);

      if (entry.isDirectory()) {
        if (!isIgnored(rel, true, combinedRules, customIgnoredDirs)) {
          walk(full);
        }
      } else if (entry.isFile()) {
        const ext = path.extname(entry.name).toLowerCase();
        if (customExts.has(ext) && !isIgnored(rel, false, combinedRules, customIgnoredDirs)) {
          scanned++;
          const lines = countFileLines(full);
          const item = {
            file: rel.replace(/\\/g, '/'),
            lines,
            maxLines,
            warnLines
          };

          if (lines >= maxLines) {
            violations.push(item);
          } else if (lines >= warnLines) {
            warnings.push(item);
          }
        }
      }
    }
  }

  // Determine target directories to scan:
  // If specific --src target (or single file via --path / positional) was passed, inspect it directly.
  if (srcTarget) {
    const target = path.resolve(root, srcTarget);
    if (fs.existsSync(target)) {
      const stat = fs.statSync(target);
      if (stat.isDirectory()) {
        walk(target);
      } else if (stat.isFile()) {
        const lines = countFileLines(target);
        scanned = 1;
        const rel = path.relative(root, target).replace(/\\/g, '/');
        const item = { file: rel, lines, maxLines, warnLines };
        if (lines >= maxLines) violations.push(item);
        else if (lines >= warnLines) warnings.push(item);
      }
    }
  } else {
    // If scanning root or a directory, check if candidate source directories exist inside it
    const detectedSrcDirs = CANDIDATE_SRC_DIRS
      .map((dir) => path.join(root, dir))
      .filter((dir) => fs.existsSync(dir) && fs.statSync(dir).isDirectory());

    if (detectedSrcDirs.length > 0) {
      for (const dir of detectedSrcDirs) {
        walk(dir);
      }
    } else {
      walk(root);
    }
  }

  // Sort worst offenders first
  violations.sort((a, b) => b.lines - a.lines);
  warnings.sort((a, b) => b.lines - a.lines);

  const strict = Boolean(options.strict);

  return {
    root,
    scanned,
    maxLines,
    warnLines,
    violations,
    warnings,
    hasDebt: violations.length > 0,
    passed: strict ? violations.length === 0 : true,
    strict
  };
}

// --- CLI Runner --------------------------------------------------------------

const isColorSupported =
  !('NO_COLOR' in process.env) &&
  (process.env.FORCE_COLOR === '1' || (process.stdout?.isTTY && process.env.TERM !== 'dumb'));

const c = {
  bold: (s) => (isColorSupported ? `\x1b[1m${s}\x1b[22m` : s),
  dim: (s) => (isColorSupported ? `\x1b[2m${s}\x1b[22m` : s),
  green: (s) => (isColorSupported ? `\x1b[32m${s}\x1b[39m` : s),
  yellow: (s) => (isColorSupported ? `\x1b[33m${s}\x1b[39m` : s),
  red: (s) => (isColorSupported ? `\x1b[31m${s}\x1b[39m` : s),
  cyan: (s) => (isColorSupported ? `\x1b[36m${s}\x1b[39m` : s)
};

export function runCli(argv = process.argv.slice(2)) {
  let rootPath = null;
  let srcPath = null;
  let targetPath = null;
  let maxLines = DEFAULT_MAX_LINES;
  let warnLines = DEFAULT_WARN_LINES;
  let formatJson = false;
  let strict = false;
  let updateBaseline = false;
  let ratchet = false;
  const excludes = [];

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--max' || arg === '--max-lines') {
      maxLines = parseInt(argv[++i], 10);
    } else if (arg === '--warn' || arg === '--warn-lines') {
      warnLines = parseInt(argv[++i], 10);
    } else if (arg === '--root' || arg === '--cwd' || arg === '--repo' || arg === '-r') {
      rootPath = argv[++i];
    } else if (arg.startsWith('--root=') || arg.startsWith('--cwd=') || arg.startsWith('--repo=')) {
      rootPath = arg.slice(arg.indexOf('=') + 1);
    } else if (arg === '--src') {
      srcPath = argv[++i];
    } else if (arg.startsWith('--src=')) {
      srcPath = arg.slice(arg.indexOf('=') + 1);
    } else if (arg === '--path') {
      targetPath = argv[++i];
    } else if (arg.startsWith('--path=')) {
      targetPath = arg.slice(arg.indexOf('=') + 1);
    } else if (arg === '--exclude') {
      excludes.push(argv[++i]);
    } else if (arg === '--strict') {
      strict = true;
    } else if (arg === '--update-baseline') {
      updateBaseline = true;
    } else if (arg === '--ratchet') {
      ratchet = true;
    } else if (arg === '--json' || arg === '--format=json' || (arg === '--format' && argv[i + 1] === 'json')) {
      if (arg === '--format') i += 1;
      formatJson = true;
    } else if (arg === '--help' || arg === '-h') {
      console.log(`
Usage: node scripts/check-loc.mjs [options] [path]

Options:
  --max, --max-lines <n>      Ceiling lines limit (default: ${DEFAULT_MAX_LINES})
  --warn, --warn-lines <n>    Soft warning threshold (default: ${DEFAULT_WARN_LINES})
  --root, --cwd, --repo <dir> Workspace root directory (default: cwd)
  --src, --path <target>      File or directory to scan (single file or subdirectory)
  --exclude <pattern>         Exclude file or directory pattern (repeatable)
  --strict                    Exit 1 if any file reaches or exceeds limit (default: advisory exit 0)
  --update-baseline           Record current >= warnLines files into .gripm/loc-baseline.json
  --ratchet                   Fail (exit 1) if any baselined file grew or any new file crossed warnLines
  --json                      Output results as JSON
  --help, -h                  Show this help message
`);
      process.exit(0);
    } else if (!arg.startsWith('--')) {
      targetPath = arg;
    }
  }

  const result = checkFileBudget({
    root: rootPath,
    src: srcPath,
    path: targetPath,
    maxLines,
    warnLines,
    exclude: excludes,
    strict
  });

  const baselinePath = path.join(result.root, '.gripm', 'loc-baseline.json');
  const trackedEntries = [...result.violations, ...result.warnings];

  if (updateBaseline) {
    const filesMap = {};
    for (const entry of trackedEntries) {
      filesMap[entry.file] = entry.lines;
    }
    fs.mkdirSync(path.dirname(baselinePath), { recursive: true });
    fs.writeFileSync(
      baselinePath,
      `${JSON.stringify({ warnLines: result.warnLines, maxLines: result.maxLines, files: filesMap }, null, 2)}\n`,
      'utf8'
    );
    console.log(`\n  ${c.green('✔')} Updated LOC baseline at ${c.cyan('.gripm/loc-baseline.json')} (${Object.keys(filesMap).length} tracked file(s)).\n`);
    process.exit(0);
  }

  if (ratchet) {
    if (!fs.existsSync(baselinePath)) {
      console.error(`\n  ${c.red('✖')} LOC ratchet failed: missing .gripm/loc-baseline.json (run with --update-baseline first).\n`);
      process.exit(1);
    }
    const baseline = JSON.parse(fs.readFileSync(baselinePath, 'utf8'));
    const baseFiles = baseline?.files || {};
    const regressions = [];
    for (const entry of trackedEntries) {
      const prev = baseFiles[entry.file];
      if (prev === undefined) {
        regressions.push({ file: entry.file, lines: entry.lines, reason: `new file >= ${result.warnLines} LOC` });
      } else if (entry.lines > prev) {
        regressions.push({ file: entry.file, lines: entry.lines, reason: `grew +${entry.lines - prev} LOC (${prev} -> ${entry.lines})` });
      }
    }
    if (regressions.length > 0) {
      console.error(`\n  ${c.red('✖ LOC RATCHET FAILED')} - modular debt increased in ${regressions.length} file(s):`);
      for (const r of regressions) {
        console.error(`    ${c.red('✖')} ${r.file.padEnd(55)} ${r.lines} LOC (${r.reason})`);
      }
      console.error('');
      process.exit(1);
    }
    console.log(`\n  ${c.green('✔ LOC Ratchet passed')} - zero modular debt regressions against .gripm/loc-baseline.json.\n`);
    process.exit(0);
  }

  if (formatJson) {
    console.log(JSON.stringify(result, null, 2));
    process.exit(result.passed ? 0 : 1);
  }

  console.log(`\n  ${c.bold('gripm')} ${c.dim('·')} File Budget & Modularity Checker\n`);
  console.log(`  Target:    ${c.cyan(result.root)}`);
  console.log(`  Scanned:   ${result.scanned} source files`);
  console.log(`  Limits:    Ceiling < ${result.maxLines} LOC · Warning >= ${result.warnLines} LOC`);
  console.log(`  Mode:      ${result.strict ? c.red('Strict (blocking gate)') : c.dim('Advisory (PO sovereignty - non-blocking)')}\n`);

  if (result.warnings.length > 0) {
    console.log(`  ${c.yellow('▲ Warnings (modular refactoring recommended):')}`);
    for (const w of result.warnings) {
      console.log(`    ${c.yellow('⚠')} ${w.file.padEnd(55)} ${c.bold(w.lines)} LOC`);
    }
    console.log('');
  }

  if (result.violations.length > 0) {
    if (result.strict) {
      console.log(`  ${c.red('✖ Violations (strict mode enabled - hard ceiling breached):')}`);
      for (const v of result.violations) {
        console.log(`    ${c.red('✖')} ${v.file.padEnd(55)} ${c.bold(v.lines)} LOC (exceeds ${result.maxLines})`);
      }
      console.log(`\n  ${c.red('✖ FILE BUDGET FAILED')} - ${result.violations.length} file(s) exceed ${result.maxLines} LOC.\n`);
      process.exit(1);
    } else {
      console.log(`  ${c.yellow('▲ Technical Debt Notice (files exceeding ' + result.maxLines + ' LOC):')}`);
      for (const v of result.violations) {
        console.log(`    ${c.yellow('⚠')} ${v.file.padEnd(55)} ${c.bold(v.lines)} LOC (exceeds ${result.maxLines})`);
      }
      console.log(`\n  ${c.dim('ℹ PO Advisory: Large files increase maintenance risk and single points of failure.')}`);
      console.log(`  ${c.dim('  Ensure a refactoring task is tracked and prioritized in the backlog (`backlog/tasks/`).')}`);
      console.log(`  ${c.dim('  The final release decision belongs to the PO.')}\n`);
      process.exit(0);
    }
  }

  console.log(`  ${c.green('✔ All files within modular limits (< ' + result.maxLines + ' LOC).')}\n`);
  process.exit(0);
}

function isSameEntryFile(argv1, selfPath) {
  if (!argv1) return false;
  if (path.resolve(argv1) === selfPath) return true;
  try {
    return fs.realpathSync(path.resolve(argv1)) === fs.realpathSync(selfPath);
  } catch {
    return false;
  }
}

const isDirectEntry = isSameEntryFile(process.argv[1], __filename);
if (isDirectEntry) {
  runCli();
}
