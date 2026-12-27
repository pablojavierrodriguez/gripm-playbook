/**
 * scripts/lib/sync-classifier.mjs
 *
 * File hashing, local file classification, orphan detection, and lockfile reader.
 */

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

export const CANONICAL_LOCK_PATH = '.gripm/playbook-lock.json';
export const LEGACY_LOCK_PATH = '.playbook-lock.json';
export const LOCK_PATH = CANONICAL_LOCK_PATH;

export const FALLBACK_STACKS = {
  react: [
    '.agents/stacks/react/STACK.md',
    '.agents/stacks/react/skills/forms-rhf-zod/SKILL.md',
    '.agents/stacks/react/skills/ui-radix-tailwind/SKILL.md',
    '.agents/stacks/react/skills/recharts-reporting/SKILL.md',
  ],
  nextjs: [
    '.agents/stacks/nextjs/STACK.md',
    '.agents/stacks/nextjs/skills/nextjs-app-router/SKILL.md',
  ],
  'typescript-strict': [
    '.agents/stacks/typescript-strict/STACK.md',
    '.agents/stacks/typescript-strict/skills/typescript-strict/SKILL.md',
  ],
  'node-api': [
    '.agents/stacks/node-api/STACK.md',
    '.agents/stacks/node-api/skills/node-api/SKILL.md',
  ],
  testing: [
    '.agents/stacks/testing/STACK.md',
    '.agents/stacks/testing/skills/testing-patterns/SKILL.md',
  ],
  'python-api': [
    '.agents/stacks/python-api/STACK.md',
    '.agents/stacks/python-api/skills/python-api/SKILL.md',
  ],
  mobile: [
    '.agents/stacks/mobile/STACK.md',
    '.agents/stacks/mobile/skills/mobile-ux-design/SKILL.md',
  ],
  pwa: [
    '.agents/stacks/pwa/STACK.md',
    '.agents/stacks/pwa/skills/pwa-assets-audit/SKILL.md',
    '.agents/stacks/pwa/skills/pwa-assets-audit/scripts/validate-manifest.mjs',
  ],
};

export const sha256 = (content) => crypto.createHash('sha256').update(content).digest('hex');

export function classifyLocalFile({ localHash, knownHash, wasCustomization }) {
  if (wasCustomization) return 'customization';
  if (knownHash && knownHash === localHash) return 'managed';
  if (knownHash) return 'customization';
  return 'unknown';
}

export function findOrphanedFiles(targetRepo, plannedFiles, lockFiles = null) {
  const agentsRoot = path.join(targetRepo, '.agents');
  if (!fs.existsSync(agentsRoot)) return [];

  const planned = new Set(plannedFiles);
  const orphans = [];

  const walk = (dir) => {
    let entries;
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(full);
        continue;
      }
      const rel = path.relative(targetRepo, full).split(path.sep).join('/');
      // Never treat @gripm/board's native skill as an orphaned Playbook file
      if (rel.startsWith('.agents/skills/gripm/')) continue;
      if (lockFiles && typeof lockFiles === 'object' && Object.keys(lockFiles).length > 0) {
        if (lockFiles[rel] && !planned.has(rel)) orphans.push(rel);
      } else {
        if (!entry.name.endsWith('.md')) continue;
        if (!planned.has(rel)) orphans.push(rel);
      }
    }
  };

  walk(agentsRoot);
  return orphans;
}

export function pruneLegacyScripts(targetRepo, lockFiles = {}, customizations = new Set(), packageBundleRoot = null) {
  const scriptsDir = path.join(targetRepo, 'scripts');
  if (!fs.existsSync(scriptsDir)) return [];
  const removed = [];

  const fallbackCandidates = [
    'scripts/audit-ux-code.cjs', 'scripts/gate-qa.mjs', 'scripts/gate-review-items.mjs',
    'scripts/check-loc.mjs', 'scripts/audit-engine.mjs', 'scripts/validate-commit-msg.mjs',
    'scripts/ux-rules.json', 'scripts/sync-playbook.mjs', 'scripts/init.mjs',
    'scripts/extract-release-notes.mjs',
    'scripts/lib/frontmatter.mjs', 'scripts/lib/terminal.mjs', 'scripts/lib/adapters.mjs',
    'scripts/lib/antigravity-agents.mjs', 'scripts/lib/antigravity-plugin.mjs',
    'scripts/lib/harness-templates.mjs', 'scripts/lib/tier-templates.mjs', 'scripts/lib/init-writers.mjs',
    'scripts/lib/pyramid.mjs', 'scripts/lib/task-inspection.mjs', 'scripts/lib/anti-slop.mjs',
    'scripts/lib/diff-verify.mjs', 'scripts/lib/provenance.mjs', 'scripts/lib/sync-classifier.mjs',
    'scripts/lib/cli-router.mjs', 'scripts/lib/selection.mjs', 'scripts/lib/commands-plugin.mjs',
    'scripts/lib/doc-checks.mjs', 'scripts/lib/catalog-validator.mjs',
    'scripts/lib/ux-catalog.cjs', 'scripts/lib/ux-expressions.cjs', 'scripts/lib/ux-jsx-parser.cjs',
    'scripts/lib/ux-profiles.cjs', 'scripts/lib/physical-hit-test.mjs',
  ];

  const candidateSet = new Set(fallbackCandidates);
  if (packageBundleRoot) {
    const manifestPath = path.join(packageBundleRoot, '.playbook-manifest.json');
    if (fs.existsSync(manifestPath)) {
      try {
        const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
        for (const entry of manifest?.core || []) {
          if (typeof entry === 'string' && entry.startsWith('scripts/')) {
            candidateSet.add(entry);
          }
        }
      } catch {}
    }
  }
  const candidates = [...candidateSet];

  const customSet = customizations instanceof Set ? customizations : new Set(customizations || []);

  for (const rel of candidates) {
    if (customSet.has(rel)) continue;
    const full = path.join(targetRepo, rel);
    if (!fs.existsSync(full)) continue;

    let canPrune = false;
    try {
      const localContent = fs.readFileSync(full, 'utf8');
      const localHash = sha256(localContent);

      if (lockFiles && lockFiles[rel] && lockFiles[rel] === localHash) {
        canPrune = true;
      } else if (packageBundleRoot) {
        const canonicalPath = path.join(packageBundleRoot, rel);
        if (fs.existsSync(canonicalPath)) {
          const canonicalHash = sha256(fs.readFileSync(canonicalPath, 'utf8'));
          if (canonicalHash === localHash) {
            canPrune = true;
          }
        }
      }
    } catch {}

    if (!canPrune) continue;

    try {
      fs.unlinkSync(full);
      removed.push(rel);
      pruneEmptyDirs(path.dirname(full), scriptsDir);
    } catch {}
  }

  pruneEmptyDirs(scriptsDir, targetRepo);
  return removed;
}

export function pruneEmptyDirs(dir, stopAt) {
  if (!fs.existsSync(dir) || dir === stopAt) return;
  try {
    const entries = fs.readdirSync(dir);
    if (entries.length === 0) {
      fs.rmdirSync(dir);
      const parent = path.dirname(dir);
      if (parent && parent !== dir && parent !== stopAt) {
        pruneEmptyDirs(parent, stopAt);
      }
    }
  } catch {}
}

export function pruneOrphanedFiles(targetRepo, orphans, customizations = new Set(), lockFiles = {}) {
  const pruned = [];
  const kept = [];
  const agentsRoot = path.join(targetRepo, '.agents');
  const customSet = customizations instanceof Set ? customizations : new Set(customizations || []);

  for (const rel of orphans) {
    const full = path.join(targetRepo, rel);
    if (!fs.existsSync(full)) continue;

    let isCustom = customSet.has(rel);
    const knownHash = lockFiles && lockFiles[rel];
    const isSha256 = typeof knownHash === 'string' && /^[a-f0-9]{64}$/i.test(knownHash);
    if (!isCustom && isSha256) {
      try {
        const localContent = fs.readFileSync(full, 'utf8');
        const localHash = sha256(localContent);
        if (localHash !== knownHash) {
          isCustom = true;
          customSet.add(rel);
        }
      } catch {
        isCustom = true;
      }
    }

    if (isCustom) {
      kept.push(rel);
      continue;
    }

    try {
      fs.unlinkSync(full);
      pruned.push(rel);
      pruneEmptyDirs(path.dirname(full), agentsRoot);
    } catch {
      kept.push(rel);
    }
  }

  return { pruned, kept };
}

export function readPackageVersion(dir) {
  if (!dir || typeof dir !== 'string') return null;
  const pkgPath = path.join(dir, 'package.json');
  if (!fs.existsSync(pkgPath)) return null;
  try {
    const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
    return typeof pkg?.version === 'string' && pkg.version.trim() ? pkg.version.trim() : null;
  } catch {
    return null;
  }
}

export function resolveLockVersion({ manifest = null, packageVersion = null, sourceDir = null, ref = null, remote = null } = {}) {
  const explicitPkgVersion = typeof packageVersion === 'string' && packageVersion.trim()
    ? packageVersion.trim()
    : null;
  if (explicitPkgVersion) return explicitPkgVersion;

  const localDir = sourceDir || (ref === 'local' ? remote : null);
  const bundleVersion = readPackageVersion(localDir);
  if (bundleVersion) return bundleVersion;

  return manifest && typeof manifest.version === 'string' && manifest.version.trim()
    ? manifest.version.trim()
    : null;
}

export function normalizeLockPlaybook(remote, targetRepo = null) {
  if (!remote || typeof remote !== 'string') return '@gripm/playbook';
  const trimmed = remote.trim();
  if (!trimmed) return '@gripm/playbook';

  const isWinAbs = /^[A-Za-z]:[\\/]/.test(trimmed);
  if (!path.isAbsolute(trimmed) && !isWinAbs) return trimmed;

  const posix = trimmed.replace(/\\/g, '/');
  if (posix.includes('/node_modules/@gripm/playbook')) return '@gripm/playbook';

  try {
    const pkgPath = path.join(trimmed, 'package.json');
    if (fs.existsSync(pkgPath)) {
      const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
      if (pkg?.name === '@gripm/playbook') return '@gripm/playbook';
    }
  } catch {}

  if (targetRepo && !isWinAbs) {
    const rel = path.relative(path.resolve(targetRepo), path.resolve(trimmed)).replace(/\\/g, '/');
    if (rel && !path.isAbsolute(rel)) return rel;
  }
  return '@gripm/playbook';
}

export function writeLockFile(targetRepo, {
  remote, ref, manifest, packageVersion = null, sourceDir = null, resolvedTier, resolvedCommitLanguage, resolvedHarnesses,
  resolvedMethodology = null, stacks, activeSelection, nextLockFiles, nextCustomizations,
}) {
  const lockPayload = {
    $comment: 'Generated by @gripm/playbook. Do not edit by hand.',
    playbook: normalizeLockPlaybook(remote, targetRepo),
    ref,
    version: resolveLockVersion({ manifest, packageVersion, sourceDir, ref, remote }),
    ...(resolvedTier ? { tier: resolvedTier } : {}),
    ...(resolvedCommitLanguage ? { commitLanguage: resolvedCommitLanguage } : {}),
    ...(resolvedMethodology ? { methodology: resolvedMethodology } : {}),
    ...(resolvedHarnesses !== null ? { harnesses: resolvedHarnesses } : {}),
    stacks,
    syncedAt: new Date().toISOString(),
    selection: activeSelection,
    files: nextLockFiles,
    customizations: [...nextCustomizations].sort(),
  };
  const lockTarget = path.join(targetRepo, CANONICAL_LOCK_PATH);
  fs.mkdirSync(path.dirname(lockTarget), { recursive: true });
  fs.writeFileSync(lockTarget, `${JSON.stringify(lockPayload, null, 2)}\n`, 'utf8');
  const legacyPath = path.join(targetRepo, LEGACY_LOCK_PATH);
  if (fs.existsSync(legacyPath)) {
    try { fs.unlinkSync(legacyPath); } catch {}
  }
}

export function resolveLockPath(targetRepo) {
  const canonical = path.join(targetRepo, CANONICAL_LOCK_PATH);
  if (fs.existsSync(canonical)) return canonical;
  const legacy = path.join(targetRepo, LEGACY_LOCK_PATH);
  if (fs.existsSync(legacy)) return legacy;
  return canonical;
}

export function readLock(targetRepo) {
  const lockPath = resolveLockPath(targetRepo);
  const empty = {
    playbook: null,
    ref: null,
    version: null,
    tier: null,
    commitLanguage: null,
    methodology: null,
    harnesses: null,
    files: {},
    customizations: [],
    selection: null,
  };
  if (!fs.existsSync(lockPath)) return empty;
  try {
    const lock = JSON.parse(fs.readFileSync(lockPath, 'utf8'));
    return {
      playbook: lock.playbook || null,
      ref: lock.ref || null,
      version: lock.version || null,
      tier: typeof lock.tier === 'string' ? lock.tier : null,
      commitLanguage: typeof lock.commitLanguage === 'string' ? lock.commitLanguage : null,
      methodology: typeof lock.methodology === 'string' ? lock.methodology : null,
      harnesses: Array.isArray(lock.harnesses) ? lock.harnesses : null,
      files: lock.files || {},
      customizations: Array.isArray(lock.customizations) ? lock.customizations : [],
      selection: lock.selection && typeof lock.selection === 'object' ? {
        skills: Array.isArray(lock.selection.skills) ? lock.selection.skills : null,
        scripts: Array.isArray(lock.selection.scripts) ? lock.selection.scripts : null,
        docs: Array.isArray(lock.selection.docs) ? lock.selection.docs : null,
        rules: Array.isArray(lock.selection.rules) ? lock.selection.rules : null,
      } : null,
      isLegacyPath: lockPath.endsWith(LEGACY_LOCK_PATH),
    };
  } catch {
    return empty;
  }
}

export function planFiles(manifest, stacks, fallbackCore = [], fallbackStacks = {}, options = {}) {
  const core = manifest ? manifest.core : fallbackCore;
  const stackSource = manifest && manifest.stacks ? manifest.stacks : fallbackStacks;

  let files = [...core];
  const unknown = [];

  for (const name of stacks) {
    const pack = stackSource[name];
    if (!pack) {
      unknown.push(name);
      continue;
    }
    const packFiles = Array.isArray(pack) ? pack : pack?.files ?? [];
    files.push(...packFiles);
  }

  if (options.selection) {
    const selSkills = options.selection.skills;
    const selDocs = options.selection.docs;
    const selRules = options.selection.rules;

    files = files.filter((f) => {
      const skillMatch = f.match(/^\.agents\/skills\/([^/]+)/);
      if (skillMatch) {
        const skillName = skillMatch[1];
        if (Array.isArray(selSkills) && !selSkills.includes(skillName)) {
          return false;
        }
      }

      if (f.startsWith('.agents/workflows/')) {
        if (options.selection.workflows === false || (Array.isArray(selSkills) && selSkills.length === 0)) {
          return false;
        }
      }

      if (f === '.agents/TEAM_PLAYBOOK.md') {
        if (Array.isArray(selRules) && !selRules.includes('team-playbook')) {
          return false;
        }
      }
      if (f === '.agents/STATE_MACHINE.md') {
        if (Array.isArray(selRules) && !selRules.includes('state-machine')) {
          return false;
        }
      }
      if (f === '.agents/rules/git-workflow.md') {
        if (Array.isArray(selRules) && !selRules.includes('git-workflow')) {
          return false;
        }
      }

      if (f === 'docs/DOMAIN_TEMPLATE.md') {
        if (Array.isArray(selDocs) && !selDocs.includes('domain')) {
          return false;
        }
      }
      if (f === 'docs/sprints/SPRINT_SPEC_TEMPLATE.md') {
        if (Array.isArray(selDocs) && !selDocs.includes('sprint-spec')) {
          return false;
        }
      }
      if (f === 'templates/ci-release-template.yml' || f === 'templates/ci-pr-template.yml') {
        if (options.ci === false) {
          return false;
        }
      }

      return true;
    });
  }

  const filtered = options.packageMode
    ? files.filter((f) => !f.startsWith('scripts/'))
    : files;

  return { files: filtered, stackSource, unknown };
}
