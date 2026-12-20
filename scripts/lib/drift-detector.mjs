/**
 * scripts/lib/drift-detector.mjs
 *
 * Zero-DSL Spec-to-Code Drift detector (PLAY-099).
 * 1. Scans living documentation (active ADRs, docs/ARCHITECTURE.md, DOMAIN.md,
 *    .agents/rules/*.md, and active tasks in doing/review) for broken file paths
 *    (DRIFT-001) and missing package.json npm scripts (DRIFT-002).
 * 2. Contrasts optional task frontmatter `scope`/`files` against actual git diff
 *    (DRIFT-003 untouched declared path, DRIFT-004 out-of-scope modified file).
 */

import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { readFrontmatter } from './frontmatter.mjs';
import { createDiagnostic } from './error-catalog.mjs';

const OBSOLETE_ADR_RE = /^\s*(?:#+\s*)?(?:status|estado)\s*[:\-]\s*(?:superseded|deprecated|obsolete|rejected|reemplazado|obsoleto|rechazado)\b/im;
const PLACEHOLDER_RE = /[<>*{}$]|v?X\.Y\.Z|XXX|TASK-ID|example|foo\/bar|path\/to|your-|my-app|my-project|consumer-|\.\.\./i;
const TRACKED_EXT_RE = /\.(?:ts|tsx|js|jsx|mjs|cjs|json|md|yml|yaml|sh|css|html)$/i;
const KNOWN_ROOT_DIRS = new Set([
  'src', 'scripts', 'docs', 'tests', 'test', '.agents', 'backlog', 'server', 'bin', 'skills', 'public', 'lib', 'app', 'packages',
]);
const IGNORED_SCOPE_PREFIXES = ['backlog/tasks/', 'BACKLOG.md', 'CHANGELOG.md'];

function isObsoleteAdr(content) {
  return OBSOLETE_ADR_RE.test(content.slice(0, 1200));
}

function normalizeRelPath(raw) {
  return String(raw || '')
    .trim()
    .replace(/\\/g, '/')
    .replace(/^\.\//, '')
    .replace(/#.*$/, '')
    .replace(/\?.*$/, '')
    .replace(/:\d+(?::\d+)?$/, '');
}

function collectLivingDocs(projectRoot) {
  const docs = [];
  const pushIfExists = (rel, kind) => {
    const full = path.join(projectRoot, rel);
    if (fs.existsSync(full) && fs.statSync(full).isFile()) {
      docs.push({ rel: rel.replace(/\\/g, '/'), full, kind });
    }
  };

  pushIfExists('docs/ARCHITECTURE.md', 'architecture');
  pushIfExists('DOMAIN.md', 'domain');

  const adrDir = path.join(projectRoot, 'docs', 'adr');
  if (fs.existsSync(adrDir) && fs.statSync(adrDir).isDirectory()) {
    for (const entry of fs.readdirSync(adrDir, { withFileTypes: true })) {
      if (!entry.isFile() || !entry.name.endsWith('.md')) continue;
      if (entry.name.toLowerCase() === 'readme.md') continue;
      const full = path.join(adrDir, entry.name);
      const content = fs.readFileSync(full, 'utf8');
      if (isObsoleteAdr(content)) continue;
      docs.push({ rel: `docs/adr/${entry.name}`, full, kind: 'adr' });
    }
  }

  const rulesDir = path.join(projectRoot, '.agents', 'rules');
  if (fs.existsSync(rulesDir) && fs.statSync(rulesDir).isDirectory()) {
    for (const entry of fs.readdirSync(rulesDir, { withFileTypes: true })) {
      if (!entry.isFile() || !entry.name.endsWith('.md')) continue;
      docs.push({ rel: `.agents/rules/${entry.name}`, full: path.join(rulesDir, entry.name), kind: 'rule' });
    }
  }

  const tasksDir = path.join(projectRoot, 'backlog', 'tasks');
  if (fs.existsSync(tasksDir) && fs.statSync(tasksDir).isDirectory()) {
    for (const entry of fs.readdirSync(tasksDir, { withFileTypes: true })) {
      if (!entry.isFile() || !entry.name.endsWith('.md')) continue;
      const full = path.join(tasksDir, entry.name);
      const content = fs.readFileSync(full, 'utf8');
      const fm = readFrontmatter(content);
      const st = String(fm?.status || '').toLowerCase();
      if (st === 'doing' || st === 'review') {
        docs.push({ rel: `backlog/tasks/${entry.name}`, full, kind: 'task' });
      }
    }
  }

  return docs;
}

function loadPackageScripts(projectRoot) {
  const pkgPath = path.join(projectRoot, 'package.json');
  if (!fs.existsSync(pkgPath)) return null;
  try {
    const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
    return pkg && typeof pkg.scripts === 'object' ? pkg.scripts : {};
  } catch {
    return null;
  }
}

function getExistingTopLevelDirs(projectRoot) {
  const dirs = new Set();
  try {
    for (const entry of fs.readdirSync(projectRoot, { withFileTypes: true })) {
      if (entry.isDirectory()) dirs.add(entry.name);
    }
  } catch {}
  return dirs;
}

function isCandidateRepoPath(raw, existingTopDirs) {
  if (!raw || raw.length > 160) return false;
  if (/^(?:https?:|mailto:|file:|#|\/|~\/|\.\.\/)/.test(raw)) return false;
  if (PLACEHOLDER_RE.test(raw)) return false;
  if (/\s/.test(raw)) return false;
  const cleaned = normalizeRelPath(raw);
  if (!cleaned || !cleaned.includes('/')) return false;
  const firstSeg = cleaned.split('/')[0];
  if (!KNOWN_ROOT_DIRS.has(firstSeg) && !existingTopDirs.has(firstSeg)) return false;
  return TRACKED_EXT_RE.test(cleaned) || cleaned.endsWith('/');
}

export function detectSpecToCodeDrift(projectRoot, options = {}) {
  const root = path.resolve(projectRoot || process.cwd());
  const docs = collectLivingDocs(root);
  const pkgScripts = loadPackageScripts(root);
  const existingTopDirs = getExistingTopLevelDirs(root);
  const diagnostics = [];
  const seen = new Set();

  const record = (code, message, file, line) => {
    const key = `${code}|${file}|${line}|${message}`;
    if (seen.has(key)) return;
    seen.add(key);
    diagnostics.push(createDiagnostic(code, message, { severity: 'warning', file, line }));
  };

  for (const doc of docs) {
    let content = '';
    try {
      content = fs.readFileSync(doc.full, 'utf8');
    } catch {
      continue;
    }

    const lines = content.replace(/\r\n/g, '\n').split('\n');
    let inFence = false;
    let inFrontmatter = false;

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      const lineNum = i + 1;
      const trimmed = line.trim();

      if (i === 0 && trimmed === '---') {
        inFrontmatter = true;
        continue;
      }
      if (inFrontmatter) {
        if (trimmed === '---') inFrontmatter = false;
        continue;
      }

      if (/^```/.test(trimmed)) {
        inFence = !inFence;
        continue;
      }
      if (inFence) continue;

      // 1. Check relative Markdown links [text](target)
      const linkRe = /\[[^\]]*\]\(([^)]+)\)/g;
      let linkMatch;
      while ((linkMatch = linkRe.exec(line)) !== null) {
        const rawTarget = linkMatch[1].trim().split(/\s+/)[0];
        if (!rawTarget || /^(?:https?:|mailto:|file:|#|conversation:)/i.test(rawTarget)) continue;
        if (PLACEHOLDER_RE.test(rawTarget)) continue;
        const cleanTarget = normalizeRelPath(rawTarget);
        if (!cleanTarget) continue;
        const fromDoc = path.resolve(path.dirname(doc.full), cleanTarget);
        const fromRoot = path.resolve(root, cleanTarget);
        if (!fs.existsSync(fromDoc) && !fs.existsSync(fromRoot)) {
          record('DRIFT-001', `Broken path reference "${cleanTarget}" in ${doc.rel}`, doc.rel, lineNum);
        }
      }

      // 2. Check inline code spans (`...`) for repo paths and `npm run <script>`
      const codeRe = /`([^`]+)`/g;
      let codeMatch;
      while ((codeMatch = codeRe.exec(line)) !== null) {
        const span = codeMatch[1].trim();
        if (!span || PLACEHOLDER_RE.test(span)) continue;

        if (pkgScripts) {
          const npmMatch = span.match(/^npm\s+run\s+([A-Za-z0-9:_-]+)(?:\s|$)/);
          if (npmMatch) {
            const scriptName = npmMatch[1];
            if (!Object.prototype.hasOwnProperty.call(pkgScripts, scriptName)) {
              record('DRIFT-002', `Referenced script "npm run ${scriptName}" does not exist in package.json`, doc.rel, lineNum);
            }
            continue;
          }
        }

        if (isCandidateRepoPath(span, existingTopDirs)) {
          const cleanTarget = normalizeRelPath(span).replace(/\/$/, '');
          const fromRoot = path.resolve(root, cleanTarget);
          const fromDoc = path.resolve(path.dirname(doc.full), cleanTarget);
          if (!fs.existsSync(fromRoot) && !fs.existsSync(fromDoc)) {
            record('DRIFT-001', `Referenced path "${cleanTarget}" does not exist on disk`, doc.rel, lineNum);
          }
        }
      }
    }
  }

  return {
    scannedDocs: docs.length,
    diagnostics,
    driftCount: diagnostics.length,
    passed: diagnostics.length === 0,
  };
}

function getWorkingTreeChangedFiles(projectRoot) {
  const files = new Set();
  const run = (args) => {
    const res = spawnSync('git', args, { cwd: projectRoot, encoding: 'utf8', timeout: 10000 });
    if (res.status !== 0 || !res.stdout) return [];
    return res.stdout.split('\0').filter(Boolean).map((f) => f.replace(/\\/g, '/'));
  };
  for (const f of run(['diff', '--name-only', '-z', 'HEAD', '--'])) files.add(f);
  for (const f of run(['ls-files', '--others', '--exclude-standard', '-z'])) files.add(f);
  return [...files];
}

function matchesScopePattern(filePath, pattern) {
  const normFile = normalizeRelPath(filePath);
  const normPat = normalizeRelPath(pattern).replace(/\/\*+$/, '').replace(/\/$/, '');
  if (!normPat) return false;
  return normFile === normPat || normFile.startsWith(`${normPat}/`);
}

export function checkTaskScopeDrift(projectRoot, frontmatter, options = {}) {
  const rawScope = Array.isArray(frontmatter?.files)
    ? frontmatter.files
    : Array.isArray(frontmatter?.scope)
      ? frontmatter.scope
      : [];
  const declared = rawScope.map((p) => normalizeRelPath(p)).filter(Boolean);
  if (declared.length === 0) {
    return { configured: false, diagnostics: [], warnings: [] };
  }

  const changedFiles = Array.isArray(options.changedFiles)
    ? options.changedFiles.map((f) => normalizeRelPath(f))
    : getWorkingTreeChangedFiles(projectRoot);

  const codeChanges = changedFiles.filter(
    (f) => !IGNORED_SCOPE_PREFIXES.some((prefix) => f === prefix || f.startsWith(prefix)),
  );

  const diagnostics = [];
  const taskFile = options.taskFile || null;

  for (const decl of declared) {
    const touched = codeChanges.some((f) => matchesScopePattern(f, decl));
    if (!touched) {
      diagnostics.push(
        createDiagnostic(
          'DRIFT-003',
          `Task scope declares "${decl}" but it was not modified in the current git diff`,
          { severity: options.strict ? 'error' : 'warning', file: taskFile },
        ),
      );
    }
  }

  for (const changed of codeChanges) {
    const allowed = declared.some((decl) => matchesScopePattern(changed, decl));
    if (!allowed) {
      diagnostics.push(
        createDiagnostic(
          'DRIFT-004',
          `Modified file "${changed}" is outside the task's declared scope/files`,
          { severity: options.strict ? 'error' : 'warning', file: changed },
        ),
      );
    }
  }

  return {
    configured: true,
    declared,
    changedFiles: codeChanges,
    diagnostics,
    warnings: diagnostics.map((d) => `[${d.code}] ${d.message}`),
  };
}
