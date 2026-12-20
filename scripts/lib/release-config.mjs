/**
 * scripts/lib/release-config.mjs
 *
 * Shared configuration loader, canonical release-notes source resolver,
 * and editorial hygiene validator for Gripm Playbook release tooling.
 */

import fs from 'node:fs';
import path from 'node:path';

export const DEFAULT_INTERNAL_ID_PATTERN = /\b(?:DEV|PLAY|SPEC|TASK|BUG|FEAT)-\d+\b/g;
export const EM_EN_DASH_PATTERN = /[\u2013\u2014]/;

export const DEFAULT_RELEASE_CONFIG = {
  notesSource: null,
  syncCommand: null,
  backlogSyncCommand: null,
  reconcileCommand: null,
  baseBranch: 'main',
  internalIdPattern: null,
};

/**
 * Normalizes version strings by trimming and stripping leading 'v' or 'V'.
 */
export function normalizeVersion(version) {
  if (!version) return '';
  return String(version).trim().replace(/^[vV]/, '');
}

/**
 * Compares two semver strings (X.Y.Z). Returns >0 if a > b, <0 if a < b, 0 if equal.
 */
export function compareSemver(a, b) {
  const pa = normalizeVersion(a).split('-')[0].split('.').map((n) => Number.parseInt(n, 10) || 0);
  const pb = normalizeVersion(b).split('-')[0].split('.').map((n) => Number.parseInt(n, 10) || 0);
  const len = Math.max(pa.length, pb.length, 3);
  for (let i = 0; i < len; i++) {
    const diff = (pa[i] || 0) - (pb[i] || 0);
    if (diff !== 0) return diff;
  }
  return 0;
}

/**
 * Reads the optional `release` section from `.gripm/config.json`.
 */
export function readReleaseConfig(repoDir = process.cwd()) {
  const root = path.resolve(repoDir);
  const cfgPath = path.join(root, '.gripm', 'config.json');
  if (!fs.existsSync(cfgPath)) {
    return { ...DEFAULT_RELEASE_CONFIG, configPath: null, found: false };
  }

  try {
    const raw = JSON.parse(fs.readFileSync(cfgPath, 'utf8'));
    const rel = raw && typeof raw.release === 'object' && raw.release !== null ? raw.release : {};
    return {
      notesSource: typeof rel.notesSource === 'string' && rel.notesSource.trim() ? rel.notesSource.trim() : null,
      syncCommand: typeof rel.syncCommand === 'string' && rel.syncCommand.trim() ? rel.syncCommand.trim() : null,
      backlogSyncCommand:
        typeof rel.backlogSyncCommand === 'string' && rel.backlogSyncCommand.trim()
          ? rel.backlogSyncCommand.trim()
          : null,
      reconcileCommand:
        typeof rel.reconcileCommand === 'string' && rel.reconcileCommand.trim() ? rel.reconcileCommand.trim() : null,
      baseBranch: typeof rel.baseBranch === 'string' && rel.baseBranch.trim() ? rel.baseBranch.trim() : 'main',
      internalIdPattern:
        typeof rel.internalIdPattern === 'string' && rel.internalIdPattern.trim()
          ? rel.internalIdPattern.trim()
          : null,
      configPath: cfgPath,
      found: true,
    };
  } catch {
    return { ...DEFAULT_RELEASE_CONFIG, configPath: cfgPath, found: false };
  }
}

/**
 * Resolves a per-version markdown file inside a releases directory (e.g. docs/releases/v1.2.0.md).
 */
export function resolvePerVersionFile(dirPath, targetVersion = null) {
  if (!fs.existsSync(dirPath) || !fs.statSync(dirPath).isDirectory()) return null;

  const files = fs
    .readdirSync(dirPath)
    .filter((f) => /\.md$/i.test(f))
    .map((f) => {
      const m = f.match(/^v?(\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?)\.md$/i);
      return m ? { file: f, version: normalizeVersion(m[1]), fullPath: path.join(dirPath, f) } : null;
    })
    .filter(Boolean);

  if (!files.length) return null;

  const normTarget = normalizeVersion(targetVersion);
  if (normTarget) {
    const exact = files.find((entry) => entry.version === normTarget);
    if (exact) return exact.fullPath;
    return null;
  }

  files.sort((a, b) => compareSemver(b.version, a.version));
  return files[0].fullPath;
}

/**
 * Resolves the canonical release notes source file for a repository.
 * Priority:
 *   1. Explicit `customSource` argument (file, directory, or template containing `vX.Y.Z` / `{version}`)
 *   2. `.gripm/config.json` -> `release.notesSource`
 *   3. Auto-detection: `backlog/releases.json`, `docs/RELEASE_NOTES.md`, `RELEASE_NOTES.md`, `CHANGELOG.md`, `docs/releases/`
 */
export function resolveCanonicalNotesSource(repoDir, { customSource = null, targetVersion = null } = {}) {
  const root = path.resolve(repoDir);
  const config = readReleaseConfig(root);
  const requested = customSource || config.notesSource;
  const normTarget = normalizeVersion(targetVersion);

  const expandSource = (spec, strictMissing) => {
    // Handle per-version template such as "docs/releases/vX.Y.Z.md" or "docs/releases/{version}.md"
    if (/(?:v?X\.Y\.Z|\{version\})/i.test(spec)) {
      if (normTarget) {
        const concrete = spec
          .replace(/vX\.Y\.Z/g, `v${normTarget}`)
          .replace(/X\.Y\.Z/g, normTarget)
          .replace(/\{version\}/gi, normTarget);
        const full = path.resolve(root, concrete);
        if (fs.existsSync(full)) return { path: full, kind: 'per-version' };
      }
      const parentDir = path.resolve(root, path.dirname(spec));
      const found = resolvePerVersionFile(parentDir, normTarget || null);
      if (found) return { path: found, kind: 'per-version' };
      if (strictMissing) {
        throw new Error(`Specified release notes source not found: ${path.resolve(root, spec)}`);
      }
      return null;
    }

    const full = path.resolve(root, spec);
    if (!fs.existsSync(full)) {
      if (strictMissing) {
        throw new Error(`Specified release notes source not found: ${full}`);
      }
      return null;
    }

    if (fs.statSync(full).isDirectory()) {
      const found = resolvePerVersionFile(full, normTarget || null);
      if (found) return { path: found, kind: 'per-version' };
      if (strictMissing) {
        throw new Error(`No versioned Markdown release notes found in directory: ${full}`);
      }
      return null;
    }

    return { path: full, kind: full.endsWith('.json') ? 'json' : 'markdown' };
  };

  if (requested) {
    return expandSource(requested, Boolean(customSource));
  }

  const autoCandidates = [
    path.join(root, 'backlog', 'releases.json'),
    path.join(root, 'docs', 'RELEASE_NOTES.md'),
    path.join(root, 'RELEASE_NOTES.md'),
    path.join(root, 'CHANGELOG.md'),
  ];

  for (const candidate of autoCandidates) {
    if (fs.existsSync(candidate)) {
      return { path: candidate, kind: candidate.endsWith('.json') ? 'json' : 'markdown' };
    }
  }

  const perVersionDir = path.join(root, 'docs', 'releases');
  const perVersionMatch = resolvePerVersionFile(perVersionDir, normTarget || null);
  if (perVersionMatch) {
    return { path: perVersionMatch, kind: 'per-version' };
  }

  return null;
}

/**
 * Compiles an internal tracking ID RegExp from an optional custom pattern string.
 */
export function buildInternalIdRegex(patternString = null) {
  if (!patternString) return new RegExp(DEFAULT_INTERNAL_ID_PATTERN.source, 'g');
  try {
    return new RegExp(patternString, 'g');
  } catch {
    return new RegExp(DEFAULT_INTERNAL_ID_PATTERN.source, 'g');
  }
}

/**
 * Validates raw (unsanitized) release title and notes body against editorial hygiene rules:
 * - REL-004: Unicode em-dash (\u2014) or en-dash (\u2013) prohibited.
 * - REL-005: Internal tracking IDs prohibited in public release titles.
 * - REL-006: Internal tracking IDs in public release notes body (warning, error in strict mode).
 */
export function validateReleaseNotesEditorial(title = '', notes = '', options = {}) {
  const findings = [];
  const idRegex = buildInternalIdRegex(options.internalIdPattern);

  const rawTitle = String(title || '');
  const rawNotes = String(notes || '');

  if (EM_EN_DASH_PATTERN.test(rawTitle)) {
    findings.push({
      code: 'REL-004',
      severity: 'ERROR',
      message: 'Release title contains a unicode em-dash or en-dash. Use standard hyphen with spaces (" - ").',
      sample: rawTitle.slice(0, 120),
    });
  }

  if (EM_EN_DASH_PATTERN.test(rawNotes)) {
    const offendingLine = rawNotes.split(/\r?\n/).find((l) => EM_EN_DASH_PATTERN.test(l)) || '';
    findings.push({
      code: 'REL-004',
      severity: 'ERROR',
      message: 'Release notes body contains a unicode em-dash or en-dash. Use standard hyphen with spaces (" - ").',
      sample: offendingLine.trim().slice(0, 120),
    });
  }

  const titleIds = [...new Set(rawTitle.match(idRegex) || [])];
  if (titleIds.length > 0) {
    findings.push({
      code: 'REL-005',
      severity: 'ERROR',
      message: `Public release title exposes internal tracking ID(s): ${titleIds.join(', ')}.`,
      ids: titleIds,
    });
  }

  const bodyIds = [...new Set(rawNotes.match(idRegex) || [])];
  if (bodyIds.length > 0) {
    findings.push({
      code: 'REL-006',
      severity: options.strict ? 'ERROR' : 'WARNING',
      message: `Release notes body references internal tracking ID(s): ${bodyIds.join(', ')}. Prefer user-facing outcomes.`,
      ids: bodyIds,
    });
  }

  return findings;
}
