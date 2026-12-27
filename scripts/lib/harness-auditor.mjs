/**
 * scripts/lib/harness-auditor.mjs
 *
 * Cross-harness instruction and MCP configuration bloat auditor (PLAY-122).
 *
 * Rules:
 *   HARNESS-001  instruction-bloat         Instruction file > 150 lines (warn) / > 300 or --max-lines (error)
 *   HARNESS-002  all-caps-boosters         High density of ALL-CAPS compliance boosters outside code fences
 *   HARNESS-003  broken-doc-reference      Backticked repo path or npm script that does not exist
 *   HARNESS-004  mcp-config-bloat          Project MCP config registers > 5 eager MCP servers
 *   HARNESS-005  duplicate-instruction-files Multiple non-symlinked full instruction files (> 80 lines each)
 */

import fs from 'node:fs';
import path from 'node:path';
import { createDiagnostic } from './error-catalog.mjs';

export const INSTRUCTION_FILES = [
  'AGENTS.md',
  'CLAUDE.md',
  '.cursorrules',
  '.github/copilot-instructions.md',
];

export const MCP_CONFIG_FILES = [
  '.mcp.json',
  '.cursor/mcp.json',
  '.vscode/mcp.json',
];

export const BOOSTER_TOKENS = [
  'MUST',
  'NEVER',
  'CRITICAL',
  'PROHIBITED',
  'ALWAYS',
  'NUNCA',
  'PROHIBIDO',
  'OBLIGATORIO',
];

const BOOSTER_RE = new RegExp(`\\b(?:${BOOSTER_TOKENS.join('|')})\\b`, 'g');
const PLACEHOLDER_RE = /[<>*{}$]|v?X\.Y\.Z|XXX|TASK-ID|example|foo\/bar|path\/to|your-|my-app|my-project|consumer-|\.\.\./i;
const TRACKED_EXT_RE = /\.(?:ts|tsx|js|jsx|mjs|cjs|json|md|yml|yaml|sh|css|html)$/i;
const KNOWN_ROOT_DIRS = new Set([
  'src', 'scripts', 'docs', 'tests', 'test', '.agents', 'backlog', 'server', 'bin', 'skills', 'public', 'lib', 'app', 'packages',
]);

function normalizeRelPath(raw) {
  return String(raw || '')
    .trim()
    .replace(/\\/g, '/')
    .replace(/^\.\//, '')
    .replace(/#.*$/, '')
    .replace(/\?.*$/, '')
    .replace(/:\d+(?::\d+)?$/, '');
}

function loadPackageScripts(root) {
  const pkgPath = path.join(root, 'package.json');
  if (!fs.existsSync(pkgPath)) return null;
  try {
    const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
    return pkg && typeof pkg.scripts === 'object' ? pkg.scripts : {};
  } catch {
    return null;
  }
}

function getExistingTopLevelDirs(root) {
  const dirs = new Set();
  try {
    for (const entry of fs.readdirSync(root, { withFileTypes: true })) {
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

function stripInlineCode(line) {
  return line.replace(/`[^`]*`/g, ' ');
}

function auditInstructionFile(root, relPath, content, { maxLines, pkgScripts, existingTopDirs }) {
  const findings = [];
  const normalized = content.replace(/\r\n/g, '\n');
  const lines = normalized.split('\n');
  const lineCount = lines.length;

  const errorLimit = Number.isInteger(maxLines) && maxLines > 0 ? maxLines : 300;
  const warnLimit = Number.isInteger(maxLines) && maxLines > 0 ? Math.min(150, maxLines) : 150;

  // HARNESS-001: Instruction bloat
  if (lineCount > errorLimit) {
    findings.push(
      createDiagnostic(
        'HARNESS-001',
        `${relPath} has ${lineCount} lines (exceeds error ceiling of ${errorLimit} lines)`,
        { severity: 'error', file: relPath, line: 1 },
      ),
    );
  } else if (lineCount > warnLimit) {
    findings.push(
      createDiagnostic(
        'HARNESS-001',
        `${relPath} has ${lineCount} lines (exceeds recommended ceiling of ${warnLimit} lines)`,
        { severity: 'warning', file: relPath, line: 1 },
      ),
    );
  }

  let inFence = false;
  let fenceMarker = '';
  let boosterCount = 0;
  let firstBoosterLine = null;
  const boosterSamples = new Set();
  const seenBroken = new Set();

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    const lineNum = i + 1;
    const trimmed = line.trim();

    const fenceMatch = trimmed.match(/^(`{3,}|~{3,})/);
    if (fenceMatch) {
      if (!inFence) {
        inFence = true;
        fenceMarker = fenceMatch[1][0];
      } else if (trimmed.startsWith(fenceMarker.repeat(3))) {
        inFence = false;
        fenceMarker = '';
      }
      continue;
    }
    if (inFence) continue;

    // HARNESS-002: All-caps compliance boosters outside code fences (and outside inline code)
    const proseOnly = stripInlineCode(line);
    const boosterMatches = proseOnly.match(BOOSTER_RE);
    if (boosterMatches) {
      boosterCount += boosterMatches.length;
      if (firstBoosterLine === null) firstBoosterLine = lineNum;
      for (const tok of boosterMatches) boosterSamples.add(tok);
    }

    // HARNESS-003: Broken backticked repo paths or npm script references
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
            const key = `script:${scriptName}`;
            if (!seenBroken.has(key)) {
              seenBroken.add(key);
              findings.push(
                createDiagnostic(
                  'HARNESS-003',
                  `Referenced script "npm run ${scriptName}" does not exist in package.json`,
                  { severity: 'error', file: relPath, line: lineNum },
                ),
              );
            }
          }
          continue;
        }
      }

      if (isCandidateRepoPath(span, existingTopDirs)) {
        const cleanTarget = normalizeRelPath(span).replace(/\/$/, '');
        const fromRoot = path.resolve(root, cleanTarget);
        const fromDoc = path.resolve(path.dirname(path.join(root, relPath)), cleanTarget);
        if (!fs.existsSync(fromRoot) && !fs.existsSync(fromDoc)) {
          const key = `path:${cleanTarget}`;
          if (!seenBroken.has(key)) {
            seenBroken.add(key);
            findings.push(
              createDiagnostic(
                'HARNESS-003',
                `Referenced path "${cleanTarget}" does not exist on disk`,
                { severity: 'error', file: relPath, line: lineNum },
              ),
            );
          }
        }
      }
    }
  }

  if (boosterCount >= 15) {
    findings.push(
      createDiagnostic(
        'HARNESS-002',
        `${relPath} contains ${boosterCount} all-caps compliance boosters (${[...boosterSamples].slice(0, 5).join(', ')})`,
        { severity: 'error', file: relPath, line: firstBoosterLine || 1 },
      ),
    );
  } else if (boosterCount >= 5) {
    findings.push(
      createDiagnostic(
        'HARNESS-002',
        `${relPath} contains ${boosterCount} all-caps compliance boosters (${[...boosterSamples].slice(0, 5).join(', ')})`,
        { severity: 'warning', file: relPath, line: firstBoosterLine || 1 },
      ),
    );
  }

  return { lineCount, boosterCount, findings };
}

function auditMcpConfigs(root) {
  const scanned = [];
  const findings = [];

  for (const relPath of MCP_CONFIG_FILES) {
    const absPath = path.join(root, relPath);
    if (!fs.existsSync(absPath)) continue;
    let parsed;
    try {
      parsed = JSON.parse(fs.readFileSync(absPath, 'utf8'));
    } catch {
      continue;
    }
    const serverMap = parsed?.mcpServers || parsed?.servers;
    const serverCount = serverMap && typeof serverMap === 'object' && !Array.isArray(serverMap)
      ? Object.keys(serverMap).length
      : 0;
    scanned.push({ file: relPath, servers: serverCount });
    if (serverCount > 5) {
      findings.push(
        createDiagnostic(
          'HARNESS-004',
          `${relPath} registers ${serverCount} eager MCP servers (recommended <= 5 to avoid context bloat)`,
          { severity: 'warning', file: relPath, line: 1 },
        ),
      );
    }
  }

  return { scanned, findings };
}

export function auditHarness(projectRoot, options = {}) {
  const root = path.resolve(projectRoot || process.cwd());
  const maxLines = options.maxLines ?? null;
  const pkgScripts = loadPackageScripts(root);
  const existingTopDirs = getExistingTopLevelDirs(root);

  const findings = [];
  const scannedInstructionFiles = [];
  const largeNonSymlinkFiles = [];

  for (const relPath of INSTRUCTION_FILES) {
    const absPath = path.join(root, relPath);
    if (!fs.existsSync(absPath)) continue;
    let stat;
    try {
      stat = fs.lstatSync(absPath);
    } catch {
      continue;
    }
    const isSymlink = stat.isSymbolicLink();
    let content;
    try {
      content = fs.readFileSync(absPath, 'utf8');
    } catch {
      continue;
    }

    const result = auditInstructionFile(root, relPath, content, { maxLines, pkgScripts, existingTopDirs });
    scannedInstructionFiles.push({
      file: relPath,
      lines: result.lineCount,
      boosters: result.boosterCount,
      symlink: isSymlink,
    });
    findings.push(...result.findings);

    if (!isSymlink && result.lineCount > 80) {
      largeNonSymlinkFiles.push({ file: relPath, lines: result.lineCount });
    }
  }

  // HARNESS-005: Duplicate full instruction files
  if (largeNonSymlinkFiles.length >= 2) {
    const summaryList = largeNonSymlinkFiles.map((f) => `${f.file} (${f.lines}L)`).join(', ');
    findings.push(
      createDiagnostic(
        'HARNESS-005',
        `Multiple full instruction files exceed 80 lines (${summaryList}); delegate to one canonical file`,
        { severity: 'warning', file: largeNonSymlinkFiles[1].file, line: 1 },
      ),
    );
  }

  const mcp = auditMcpConfigs(root);
  findings.push(...mcp.findings);

  const errors = findings.filter((f) => f.severity === 'error').length;
  const warnings = findings.filter((f) => f.severity === 'warning').length;

  return {
    repo: root,
    passed: errors === 0,
    summary: {
      instructionFiles: scannedInstructionFiles.length,
      mcpConfigs: mcp.scanned.length,
      errors,
      warnings,
      total: findings.length,
    },
    files: scannedInstructionFiles,
    mcpConfigs: mcp.scanned,
    findings,
  };
}
