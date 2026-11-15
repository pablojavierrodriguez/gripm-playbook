/**
 * scripts/lib/root-skills.mjs
 *
 * Canonical discovery, parity validation, and synchronization between `.agents/`
 * skill definitions (core + stack skills) and root `skills/<skill-name>/` for
 * Agent Skills / `skills.sh` (`npx skills add`) compatibility.
 */

import fs from 'node:fs';
import path from 'node:path';

/**
 * Recursively collects all non-empty files inside a skill directory,
 * returning POSIX relative paths sorted deterministically.
 */
function collectSkillFiles(skillDir) {
  const files = [];

  const walk = (dir) => {
    const entries = fs
      .readdirSync(dir, { withFileTypes: true })
      .sort((a, b) => a.name.localeCompare(b.name));

    for (const entry of entries) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(full);
      } else if (entry.isFile()) {
        files.push(path.relative(skillDir, full).split(path.sep).join('/'));
      }
    }
  };

  walk(skillDir);
  return files;
}

/**
 * Discovers all canonical skills from `.agents/skills/*` and
 * `.agents/stacks/<stack>/skills/*`.
 *
 * Returns `{ skills, collisions }`.
 */
export function discoverCanonicalSkills(root) {
  const sources = [];

  const coreSkillsDir = path.join(root, '.agents', 'skills');
  if (fs.existsSync(coreSkillsDir)) {
    for (const entry of fs.readdirSync(coreSkillsDir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
      if (!entry.isDirectory()) continue;
      sources.push({
        name: entry.name,
        layer: 'core',
        stack: null,
        sourceDir: path.join(coreSkillsDir, entry.name),
      });
    }
  }

  const stacksDir = path.join(root, '.agents', 'stacks');
  if (fs.existsSync(stacksDir)) {
    for (const stackEntry of fs.readdirSync(stacksDir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
      if (!stackEntry.isDirectory()) continue;
      const stackSkillsDir = path.join(stacksDir, stackEntry.name, 'skills');
      if (!fs.existsSync(stackSkillsDir)) continue;
      for (const entry of fs.readdirSync(stackSkillsDir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
        if (!entry.isDirectory()) continue;
        sources.push({
          name: entry.name,
          layer: 'stack',
          stack: stackEntry.name,
          sourceDir: path.join(stackSkillsDir, entry.name),
        });
      }
    }
  }

  const byName = new Map();
  const collisions = [];

  for (const item of sources) {
    const files = collectSkillFiles(item.sourceDir);
    if (!files.includes('SKILL.md')) continue;

    const record = {
      ...item,
      relSourceDir: path.relative(root, item.sourceDir).split(path.sep).join('/'),
      files,
    };

    if (byName.has(item.name)) {
      collisions.push({
        name: item.name,
        existing: byName.get(item.name).relSourceDir,
        duplicate: record.relSourceDir,
      });
      continue;
    }

    byName.set(item.name, record);
  }

  return {
    skills: [...byName.values()].sort((a, b) => a.name.localeCompare(b.name)),
    collisions,
  };
}

/**
 * Checks 100% file and byte-content parity between `.agents/` skills and root
 * `skills/<skill-name>/`. Reports all violations via `onFail('skills-parity', msg)`.
 */
export function checkRootSkillsParity(root, onFail) {
  const { skills, collisions } = discoverCanonicalSkills(root);
  const errors = [];

  const report = (message) => {
    errors.push(message);
    if (onFail) onFail('skills-parity', message);
  };

  for (const col of collisions) {
    report(
      `Skill name collision for "${col.name}": declared in both ${col.existing} and ${col.duplicate}. Root skills/<name>/ requires unique skill names.`,
    );
  }

  const rootSkillsDir = path.join(root, 'skills');
  if (!fs.existsSync(rootSkillsDir) || !fs.statSync(rootSkillsDir).isDirectory()) {
    report('Root skills/ directory is missing. Run "npm run skills:sync" to generate it from .agents/.');
    return errors;
  }

  const canonicalNames = new Set(skills.map((s) => s.name));
  const actualEntries = fs.readdirSync(rootSkillsDir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name));

  for (const entry of actualEntries) {
    if (!entry.isDirectory()) {
      report(`Unexpected file in root skills/: skills/${entry.name}. Only <skill-name>/ directories are allowed.`);
      continue;
    }
    if (!canonicalNames.has(entry.name)) {
      report(`Orphan skill directory skills/${entry.name}/ has no canonical source in .agents/. Run "npm run skills:sync" to prune it.`);
    }
  }

  for (const skill of skills) {
    const targetSkillDir = path.join(rootSkillsDir, skill.name);
    if (!fs.existsSync(targetSkillDir) || !fs.statSync(targetSkillDir).isDirectory()) {
      report(`Missing mirrored skill skills/${skill.name}/ (source: ${skill.relSourceDir}). Run "npm run skills:sync".`);
      continue;
    }

    const expectedFiles = new Set(skill.files);
    const actualFiles = collectSkillFiles(targetSkillDir);

    for (const rel of skill.files) {
      const targetFile = path.join(targetSkillDir, rel);
      if (!fs.existsSync(targetFile)) {
        report(`Missing mirrored file skills/${skill.name}/${rel} (source: ${skill.relSourceDir}/${rel}). Run "npm run skills:sync".`);
        continue;
      }
      const srcBuf = fs.readFileSync(path.join(skill.sourceDir, rel));
      const dstBuf = fs.readFileSync(targetFile);
      if (!srcBuf.equals(dstBuf)) {
        report(`Drift detected in skills/${skill.name}/${rel} vs ${skill.relSourceDir}/${rel}. Run "npm run skills:sync".`);
      }
    }

    for (const rel of actualFiles) {
      if (!expectedFiles.has(rel)) {
        report(`Stale file in root mirror: skills/${skill.name}/${rel} does not exist in ${skill.relSourceDir}/. Run "npm run skills:sync".`);
      }
    }

    const expectedDirs = new Set(
      skill.files
        .map((rel) => path.posix.dirname(rel))
        .filter((d) => d !== '.'),
    );
    const checkEmptyDirs = (dir) => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        if (!entry.isDirectory()) continue;
        const full = path.join(dir, entry.name);
        const relDir = path.relative(targetSkillDir, full).split(path.sep).join('/');
        const children = fs.readdirSync(full);
        if (children.length === 0 && !expectedDirs.has(relDir)) {
          report(`Empty orphan directory in root mirror: skills/${skill.name}/${relDir}/. Run "npm run skills:sync".`);
        } else {
          checkEmptyDirs(full);
        }
      }
    };
    checkEmptyDirs(targetSkillDir);
  }

  return errors;
}

function pruneEmptySubdirs(dir, stopAt) {
  if (!fs.existsSync(dir)) return;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      pruneEmptySubdirs(path.join(dir, entry.name), stopAt);
    }
  }
  if (dir !== stopAt && fs.readdirSync(dir).length === 0) {
    fs.rmdirSync(dir);
  }
}

/**
 * Synchronizes root `skills/<skill-name>/` from canonical `.agents/` skill
 * directories. Throws on skill name collisions.
 */
export function syncRootSkills(root, options = {}) {
  const dryRun = Boolean(options.dryRun);
  const { skills, collisions } = discoverCanonicalSkills(root);

  if (collisions.length > 0) {
    const details = collisions.map((c) => `${c.name} (${c.existing} vs ${c.duplicate})`).join(', ');
    throw new Error(`Skill name collision detected: ${details}`);
  }

  const rootSkillsDir = path.join(root, 'skills');
  const stats = {
    skills: skills.map((s) => s.name),
    created: 0,
    updated: 0,
    unchanged: 0,
    removed: 0,
  };

  if (!dryRun) {
    fs.mkdirSync(rootSkillsDir, { recursive: true });
  }

  const expectedSkills = new Set(skills.map((s) => s.name));

  if (fs.existsSync(rootSkillsDir)) {
    for (const entry of fs.readdirSync(rootSkillsDir, { withFileTypes: true })) {
      const targetPath = path.join(rootSkillsDir, entry.name);
      if (!entry.isDirectory() || !expectedSkills.has(entry.name)) {
        if (!dryRun) fs.rmSync(targetPath, { recursive: true, force: true });
        stats.removed += 1;
      }
    }
  }

  for (const skill of skills) {
    const targetSkillDir = path.join(rootSkillsDir, skill.name);
    const expectedFiles = new Set(skill.files);

    if (fs.existsSync(targetSkillDir)) {
      for (const rel of collectSkillFiles(targetSkillDir)) {
        if (!expectedFiles.has(rel)) {
          if (!dryRun) fs.unlinkSync(path.join(targetSkillDir, rel));
          stats.removed += 1;
        }
      }
      if (!dryRun) pruneEmptySubdirs(targetSkillDir, targetSkillDir);
    }

    for (const rel of skill.files) {
      const srcFile = path.join(skill.sourceDir, rel);
      const dstFile = path.join(targetSkillDir, rel);
      const srcBuf = fs.readFileSync(srcFile);

      if (!fs.existsSync(dstFile)) {
        if (!dryRun) {
          fs.mkdirSync(path.dirname(dstFile), { recursive: true });
          fs.writeFileSync(dstFile, srcBuf);
        }
        stats.created += 1;
      } else {
        const dstBuf = fs.readFileSync(dstFile);
        if (srcBuf.equals(dstBuf)) {
          stats.unchanged += 1;
        } else {
          if (!dryRun) {
            fs.mkdirSync(path.dirname(dstFile), { recursive: true });
            fs.writeFileSync(dstFile, srcBuf);
          }
          stats.updated += 1;
        }
      }
    }
  }

  return stats;
}
