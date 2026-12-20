#!/usr/bin/env node

/**
 * scripts/extract-release-notes.mjs
 *
 * Universal agnostic release notes extractor for Gripm Playbook projects.
 * Extracts release title and release notes from either:
 *   - backlog/releases.json (Gripm Board structured format)
 *   - docs/RELEASE_NOTES.md (or RELEASE_NOTES.md / CHANGELOG.md)
 *
 * Outputs:
 *   - release-title.txt
 *   - release-notes.txt
 *
 * Invariants:
 *   - Normalizes line endings to LF (\n).
 *   - Replaces any unicode em-dash (\u2014) or en-dash (\u2013) with standard hyphen ' - '.
 *   - Strips internal tracking ticket prefixes from release titles if present.
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { isDirectEntrypoint } from './lib/cli-router.mjs';
import {
  readReleaseConfig,
  resolveCanonicalNotesSource,
  validateReleaseNotesEditorial,
} from './lib/release-config.mjs';

const __filename = fileURLToPath(import.meta.url);

/**
 * Normalizes version strings by trimming and stripping leading 'v' or 'V'.
 * e.g. "v1.2.0" -> "1.2.0", "  1.2.0  " -> "1.2.0"
 */
export function normalizeVersion(version) {
  if (!version) return '';
  return String(version).trim().replace(/^[vV]/, '');
}

/**
 * Normalizes line endings to LF (\n) and strips trailing carriage returns.
 */
export function normalizeLineEndings(text) {
  if (!text) return '';
  return String(text).replace(/\r\n/g, '\n').replace(/\r/g, '\n');
}

/**
 * Replaces unicode em-dashes (\u2014) and en-dashes (\u2013) with standard hyphen ' - '.
 * Also cleans up adjacent whitespace around the replaced hyphens.
 */
export function sanitizeAntiEmDash(text) {
  if (!text) return '';
  return String(text)
    .replace(/^(\s*)[\u2014\u2013]\s*/gm, '$1- ')
    .replace(/[ \t]*[\u2014\u2013][ \t]*/g, ' - ')
    .replace(/[ \t]{2,}-[ \t]{2,}/g, ' - ')
    .replace(/[ \t]+-[ \t]+/g, ' - ');
}

/**
 * Formats a clean release title ensuring standard prefix and hyphenation.
 */
export function formatReleaseTitle(rawTitle, version) {
  const normVer = normalizeVersion(version);
  let clean = sanitizeAntiEmDash(rawTitle || '').trim();

  // Strip leading brackets if present, e.g. [2.10.0] or [v2.10.0]
  if (clean.startsWith('[')) {
    clean = clean.replace(/^\[[vV]?[^\]]+\]\s*(?:-\s*)?/, '').trim();
  }

  if (!clean) {
    return normVer ? `v${normVer}` : 'Release';
  }

  // Ensure consistent 'vX.Y.Z - Title' format if version is known
  if (normVer && !clean.startsWith(`v${normVer}`) && !clean.startsWith(normVer)) {
    return `v${normVer} - ${clean}`;
  }

  return clean;
}

/**
 * Extracts release title and body from JSON content (backlog/releases.json).
 */
export function extractFromReleasesJson(content, targetVersion = null) {
  let data;
  try {
    data = typeof content === 'string' ? JSON.parse(content) : content;
  } catch (err) {
    throw new Error(`Invalid JSON in release source: ${err.message}`);
  }

  const releases = Array.isArray(data)
    ? data
    : Array.isArray(data?.releases)
      ? data.releases
      : Object.values(data || {});

  if (!releases.length) {
    throw new Error('No releases found in releases.json');
  }

  const normTarget = normalizeVersion(targetVersion);

  let match = null;
  if (normTarget) {
    match = releases.find((r) => {
      const v = normalizeVersion(r.version);
      if (v === normTarget) return true;
      // Also match against id e.g. rel-1-11-0 -> 1.11.0
      if (r.id && r.id.replace(/^rel-/, '').replace(/-/g, '.') === normTarget) return true;
      return false;
    });
  } else {
    // Default to the first (latest) release
    match = releases[0];
  }

  if (!match) {
    throw new Error(`Release version "${targetVersion}" not found in releases.json`);
  }

  const version = match.version || normTarget;
  const rawTitle = match.title || (match.summary ? `v${version} - ${match.summary.slice(0, 60)}` : `v${version}`);
  const title = formatReleaseTitle(rawTitle, version);

  const rawNotes = match.markdownContent || match.notes || match.summary || match.description || match.scopeNotes || '';
  const notes = sanitizeAntiEmDash(normalizeLineEndings(rawNotes)).trim();

  return {
    version: normalizeVersion(version),
    rawTitle: String(rawTitle || ''),
    rawNotes: normalizeLineEndings(rawNotes).trim(),
    title,
    notes,
  };
}

/**
 * Extracts release title and body from Markdown content (docs/RELEASE_NOTES.md).
 */
export function extractFromMarkdown(content, targetVersion = null) {
  const normalized = normalizeLineEndings(content);
  const lines = normalized.split('\n');

  const normTarget = normalizeVersion(targetVersion);

  // Regex to match release headers:
  // ## [1.2.0] - 2026-11-08 - Title
  // ## v1.2.0 - Title
  // ## 1.2.0 - Title
  // ## [1.2.0]
  const headerRegex = /^##\s+(?:\[([vV]?\d[^\]]*)\]|([vV]?\d\S*))(?:\s*-\s*(\d{4}-\d{2}-\d{2}))?(?:\s*(?:-|:)?\s*(.*))?$/;

  const sections = [];
  let current = null;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const match = line.match(headerRegex);

    if (match) {
      if (current) {
        current.body = current.bodyLines.join('\n').trim();
        sections.push(current);
      }
      const rawVer = match[1] || match[2] || '';
      const date = match[3] || '';
      const headline = match[4] || '';
      current = {
        version: normalizeVersion(rawVer),
        rawVer,
        date,
        headline: headline.trim(),
        fullHeader: line.replace(/^##\s+/, '').trim(),
        bodyLines: [],
      };
    } else if (current) {
      // Check if next level-1 or level-2 heading begins
      if (/^#\s+/.test(line) || (/^##\s+/.test(line) && !headerRegex.test(line))) {
        current.body = current.bodyLines.join('\n').trim();
        sections.push(current);
        current = null;
      } else {
        current.bodyLines.push(line);
      }
    }
  }

  if (current) {
    current.body = current.bodyLines.join('\n').trim();
    sections.push(current);
  }

  if (!sections.length) {
    throw new Error('No release sections found in Markdown document');
  }

  let selected = null;
  if (normTarget) {
    selected = sections.find((s) => s.version === normTarget);
  } else {
    selected = sections[0];
  }

  if (!selected) {
    throw new Error(`Release version "${targetVersion}" not found in Markdown document`);
  }

  const version = selected.version;
  let rawTitle = '';
  if (selected.headline) {
    rawTitle = `v${version} - ${selected.headline}`;
  } else if (selected.fullHeader) {
    rawTitle = selected.fullHeader;
  } else {
    rawTitle = `v${version}`;
  }

  const title = formatReleaseTitle(rawTitle, version);
  const notes = sanitizeAntiEmDash(normalizeLineEndings(selected.body)).trim();

  return {
    version,
    rawTitle,
    rawNotes: normalizeLineEndings(selected.body).trim(),
    title,
    notes,
  };
}

/**
 * Extracts release title and body from a single per-version Markdown file (e.g. docs/releases/v1.2.0.md).
 */
export function extractFromPerVersionMarkdown(content, filePath, targetVersion = null) {
  const normalized = normalizeLineEndings(content).trim();
  const baseName = path.basename(filePath, path.extname(filePath));
  const versionFromFile = normalizeVersion(baseName);
  const version = normalizeVersion(targetVersion) || versionFromFile;

  // If the file uses standard ## [X.Y.Z] section syntax, delegate to extractFromMarkdown
  try {
    return extractFromMarkdown(normalized, version || null);
  } catch {
    // Fall back to level-1 heading "# v1.2.0 - Title" or plain body
  }

  const lines = normalized.split('\n');
  let rawTitle = version ? `v${version}` : 'Release';
  let bodyLines = lines;

  if (lines[0] && /^#\s+/.test(lines[0])) {
    rawTitle = lines[0].replace(/^#\s+/, '').trim();
    bodyLines = lines.slice(1);
  }

  const rawNotes = bodyLines.join('\n').trim();
  const title = formatReleaseTitle(rawTitle, version);
  const notes = sanitizeAntiEmDash(rawNotes).trim();

  return {
    version,
    rawTitle,
    rawNotes,
    title,
    notes,
  };
}

/**
 * Extracts raw (unsanitized) and sanitized release section from a resolved source path.
 */
export function extractRawReleaseSection(sourcePath, targetVersion = null) {
  const rawContent = fs.readFileSync(sourcePath, 'utf8');
  if (sourcePath.endsWith('.json')) {
    return extractFromReleasesJson(rawContent, targetVersion);
  }
  const base = path.basename(sourcePath);
  if (/^v?\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?\.md$/i.test(base)) {
    return extractFromPerVersionMarkdown(rawContent, sourcePath, targetVersion);
  }
  return extractFromMarkdown(rawContent, targetVersion);
}

/**
 * Resolves the candidate source file in repository (honoring .gripm/config.json release.notesSource).
 */
export function resolveReleaseSource(repoDir, customSource = null, targetVersion = null) {
  const resolved = resolveCanonicalNotesSource(repoDir, { customSource, targetVersion });
  return resolved ? resolved.path : null;
}

/**
 * Reads package.json version if present.
 */
export function getPackageVersion(repoDir) {
  const pkgPath = path.join(repoDir, 'package.json');
  if (!fs.existsSync(pkgPath)) return null;
  try {
    const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
    return pkg.version || null;
  } catch {
    return null;
  }
}

/**
 * Main programmatic extraction function.
 */
export function extractReleaseNotes({
  repoDir = process.cwd(),
  source = null,
  version = null,
  outDir = null,
  writeFiles = true,
} = {}) {
  const root = path.resolve(repoDir);
  const targetVersion = version || getPackageVersion(root);
  const sourcePath = resolveReleaseSource(root, source, targetVersion);

  if (!sourcePath) {
    throw new Error(
      `No release notes source found in ${root}. Expected .gripm/config.json release.notesSource, backlog/releases.json, docs/RELEASE_NOTES.md, CHANGELOG.md, or docs/releases/vX.Y.Z.md.`
    );
  }

  const result = extractRawReleaseSection(sourcePath, targetVersion);

  if (!writeFiles) {
    return {
      ...result,
      sourcePath,
      titlePath: null,
      notesPath: null,
    };
  }

  const destinationDir = outDir ? path.resolve(outDir) : root;
  fs.mkdirSync(destinationDir, { recursive: true });

  const titlePath = path.join(destinationDir, 'release-title.txt');
  const notesPath = path.join(destinationDir, 'release-notes.txt');

  fs.writeFileSync(titlePath, `${result.title}\n`, 'utf8');
  fs.writeFileSync(notesPath, `${result.notes}\n`, 'utf8');

  return {
    ...result,
    sourcePath,
    titlePath,
    notesPath,
  };
}

/**
 * CLI Runner
 */
export async function runCli(argv = process.argv.slice(2)) {
  let version = null;
  let source = null;
  let outDir = null;
  let repoDir = process.cwd();
  let toStdout = false;
  let titleOnly = false;
  let checkOnly = false;
  let strict = false;

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--help' || arg === '-h') {
      console.log(`
Usage:
  playbook extract-notes [version] [options]
  node scripts/extract-release-notes.mjs [version] [options]

Arguments:
  version               Target release version (e.g. 1.2.0 or v1.2.0). Defaults to package.json.

Options:
  --repo <dir>          Repository root directory (default: current directory).
  --source <path>       Path to releases.json, RELEASE_NOTES.md, CHANGELOG.md, or docs/releases/.
  --out-dir <dir>       Directory to write output files (default: current directory).
  --stdout              Print normalized release notes to stdout without writing files.
  --title-only          Print clean release title to stdout without writing files.
  --check               Validate editorial hygiene (Anti-Em-Dash & zero internal IDs in title) without writing files.
  --strict              With --check, also fail on internal tracking IDs in release notes body.
  --help, -h            Show this help message.
`);
      return;
    }
    if (arg === '--source') {
      source = argv[++i];
    } else if (arg === '--out-dir') {
      outDir = argv[++i];
    } else if (arg === '--repo' || arg === '--cwd') {
      repoDir = argv[++i];
    } else if (arg === '--stdout') {
      toStdout = true;
    } else if (arg === '--title-only') {
      titleOnly = true;
    } else if (arg === '--check') {
      checkOnly = true;
    } else if (arg === '--strict') {
      strict = true;
    } else if (!arg.startsWith('-') && !version) {
      version = arg;
    }
  }

  try {
    const writeFiles = !toStdout && !titleOnly && !checkOnly;
    const result = extractReleaseNotes({
      repoDir,
      source,
      version,
      outDir,
      writeFiles,
    });

    if (checkOnly) {
      const cfg = readReleaseConfig(repoDir);
      const findings = validateReleaseNotesEditorial(result.rawTitle, result.rawNotes, {
        internalIdPattern: cfg.internalIdPattern,
        strict,
      });
      const errors = findings.filter((f) => f.severity === 'ERROR');
      const warnings = findings.filter((f) => f.severity === 'WARNING');
      for (const f of findings) {
        const prefix = f.severity === 'ERROR' ? '✖' : '⚠';
        console.error(`${prefix} [${f.code}] ${f.message}`);
      }
      if (errors.length > 0 || (strict && warnings.length > 0)) {
        process.exit(1);
      }
      console.log(`✔ Editorial check passed for v${result.version} (${result.sourcePath})`);
      return;
    }

    if (titleOnly) {
      process.stdout.write(`${result.title}\n`);
      return;
    }

    if (toStdout) {
      process.stdout.write(`${result.notes}\n`);
      return;
    }

    console.log(`✔ Extracted release notes for v${result.version}`);
    console.log(`  Source: ${result.sourcePath}`);
    console.log(`  Title:  ${result.titlePath} (${result.title})`);
    console.log(`  Notes:  ${result.notesPath} (${result.notes.length} characters)`);
  } catch (err) {
    console.error(`✖ Extraction failed: ${err.message}`);
    process.exit(1);
  }
}

if (isDirectEntrypoint(process.argv[1], __filename)) {
  runCli();
}
