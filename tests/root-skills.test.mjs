import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  discoverCanonicalSkills,
  checkRootSkillsParity,
  syncRootSkills,
} from '../scripts/lib/root-skills.mjs';
import { runPlaybookSync, FALLBACK_CORE_FILES } from '../scripts/sync-playbook.mjs';
import { runInit } from '../scripts/init.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SYNC_ROOT_SKILLS_CLI = path.join(ROOT, 'scripts', 'sync-root-skills.mjs');

function createSandboxCopy(mutate) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'root-skills-'));
  for (const rel of ['scripts', 'docs', '.agents', 'skills', 'backlog', 'tests']) {
    const from = path.join(ROOT, rel);
    if (fs.existsSync(from)) {
      fs.cpSync(from, path.join(dir, rel), { recursive: true });
    }
  }
  for (const rel of ['package.json', '.playbook-manifest.json', 'AGENTS.md', 'CONTRIBUTING.md', 'CHANGELOG.md', 'README.md', 'llms.txt', '.locignore', '.gitignore']) {
    const from = path.join(ROOT, rel);
    if (fs.existsSync(from)) fs.copyFileSync(from, path.join(dir, rel));
  }
  if (mutate) mutate(dir);
  return dir;
}

function runValidator(dir) {
  try {
    const stdout = execFileSync(process.execPath, [path.join(dir, 'scripts', 'validate-repo.mjs')], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    return { code: 0, stdout };
  } catch (err) {
    if (err.status === undefined) throw err;
    return { code: err.status, stdout: `${err.stdout || ''}${err.stderr || ''}` };
  }
}

describe('root skills/ layout for skills.sh and npx skills add (PLAY-074 AC #1)', () => {
  test('exposes all core and stack skills at skills/<skill-name>/SKILL.md', () => {
    const { skills, collisions } = discoverCanonicalSkills(ROOT);
    assert.deepEqual(collisions, [], 'canonical skills must have zero name collisions');

    const expectedCore = [
      'code-level-ux-auditor',
      'market-researcher',
      'pm-orchestrator',
      'principal-engineer',
      'product-designer',
      'qa-auditor',
      'release-management',
    ];
    const expectedStack = [
      'forms-rhf-zod',
      'mobile-ux-design',
      'nextjs-app-router',
      'node-api',
      'pwa-assets-audit',
      'python-api',
      'recharts-reporting',
      'testing-patterns',
      'typescript-strict',
      'ui-radix-tailwind',
    ];

    const discoveredNames = skills.map((s) => s.name);
    for (const name of [...expectedCore, ...expectedStack]) {
      assert.ok(discoveredNames.includes(name), `missing discovered skill "${name}"`);
      assert.ok(
        fs.existsSync(path.join(ROOT, 'skills', name, 'SKILL.md')),
        `missing root skills/${name}/SKILL.md`,
      );
    }

    assert.ok(
      fs.existsSync(path.join(ROOT, 'skills', 'principal-engineer', 'references', 'oxlint-anti-slop.md')),
      'bundled references/ inside principal-engineer must be mirrored',
    );
    assert.ok(
      fs.existsSync(path.join(ROOT, 'skills', 'pwa-assets-audit', 'scripts', 'validate-manifest.mjs')),
      'bundled scripts/ inside pwa-assets-audit must be mirrored',
    );

    const rootEntries = fs.readdirSync(path.join(ROOT, 'skills'));
    for (const nonSkill of ['rules', 'stacks', 'TEAM_PLAYBOOK.md', 'STATE_MACHINE.md', 'git-workflow.md', 'STACK.md']) {
      assert.ok(!rootEntries.includes(nonSkill), `non-skill entry "${nonSkill}" must not appear in root skills/`);
    }
  });

  test('every skills/<skill-name>/SKILL.md has valid Agent Skills YAML frontmatter', () => {
    const skillDirs = fs
      .readdirSync(path.join(ROOT, 'skills'), { withFileTypes: true })
      .filter((e) => e.isDirectory())
      .map((e) => e.name);

    assert.ok(skillDirs.length >= 17);

    for (const name of skillDirs) {
      assert.match(name, /^[a-z0-9-]+$/, `skill directory "${name}" must be lowercase kebab-case`);
      const content = fs.readFileSync(path.join(ROOT, 'skills', name, 'SKILL.md'), 'utf8').replace(/\r\n/g, '\n');
      assert.ok(content.startsWith('---\n'), `skills/${name}/SKILL.md must start with YAML frontmatter`);
      const end = content.indexOf('\n---', 4);
      assert.ok(end !== -1, `skills/${name}/SKILL.md frontmatter must be closed`);
      const fm = content.slice(4, end);
      const nameMatch = fm.match(/^name:\s*(.+)$/m);
      const descMatch = fm.match(/^description:\s*(.+)$/m);
      assert.ok(nameMatch && nameMatch[1].trim() === name, `skills/${name}/SKILL.md frontmatter name must match folder`);
      assert.ok(descMatch && descMatch[1].trim().length > 0, `skills/${name}/SKILL.md must declare non-empty description`);
    }
  });

  test('package.json exposes skills:sync script and includes skills in published files', () => {
    const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
    assert.equal(pkg.scripts['skills:sync'], 'node scripts/sync-root-skills.mjs');
    assert.ok(Array.isArray(pkg.files) && pkg.files.includes('skills'), 'package.json files must include "skills"');
  });
});

describe('validate-repo.mjs parity enforcement (PLAY-074 AC #2)', () => {
  test('real repo passes checkRootSkillsParity and validate-repo.mjs', () => {
    const errors = checkRootSkillsParity(ROOT);
    assert.deepEqual(errors, []);
    const { code } = runValidator(ROOT);
    assert.equal(code, 0);
  });

  test('fails when a skill directory is missing from root skills/', () => {
    const dir = createSandboxCopy((root) => {
      fs.rmSync(path.join(root, 'skills', 'qa-auditor'), { recursive: true, force: true });
    });
    const { code, stdout } = runValidator(dir);
    assert.notEqual(code, 0);
    assert.match(stdout, /\[skills-parity\].*Missing mirrored skill skills\/qa-auditor/);
    fs.rmSync(dir, { recursive: true, force: true });
  });

  test('fails when an orphan directory exists in root skills/', () => {
    const dir = createSandboxCopy((root) => {
      fs.mkdirSync(path.join(root, 'skills', 'stale-skill'), { recursive: true });
      fs.writeFileSync(path.join(root, 'skills', 'stale-skill', 'SKILL.md'), '---\nname: stale-skill\ndescription: stale\n---\n');
    });
    const { code, stdout } = runValidator(dir);
    assert.notEqual(code, 0);
    assert.match(stdout, /\[skills-parity\].*Orphan skill directory skills\/stale-skill/);
    fs.rmSync(dir, { recursive: true, force: true });
  });

  test('fails when a mirrored skill file drifts from .agents/', () => {
    const dir = createSandboxCopy((root) => {
      const target = path.join(root, 'skills', 'principal-engineer', 'SKILL.md');
      fs.writeFileSync(target, `${fs.readFileSync(target, 'utf8')}\n<!-- drift -->\n`);
    });
    const { code, stdout } = runValidator(dir);
    assert.notEqual(code, 0);
    assert.match(stdout, /\[skills-parity\].*Drift detected in skills\/principal-engineer\/SKILL\.md/);
    fs.rmSync(dir, { recursive: true, force: true });
  });

  test('fails when an orphan file or empty directory exists inside a mirrored skill', () => {
    const dir = createSandboxCopy((root) => {
      fs.writeFileSync(path.join(root, 'skills', 'market-researcher', 'EXTRA.md'), '# stray\n');
      fs.mkdirSync(path.join(root, 'skills', 'market-researcher', 'empty-sub'), { recursive: true });
    });
    const { code, stdout } = runValidator(dir);
    assert.notEqual(code, 0);
    assert.match(stdout, /\[skills-parity\].*Stale file in root mirror: skills\/market-researcher\/EXTRA\.md/);
    assert.match(stdout, /\[skills-parity\].*Empty orphan directory in root mirror: skills\/market-researcher\/empty-sub/);
    fs.rmSync(dir, { recursive: true, force: true });
  });

  test('fails on skill name collision between core and stack skills', () => {
    const dir = createSandboxCopy((root) => {
      const collidingDir = path.join(root, '.agents', 'stacks', 'react', 'skills', 'qa-auditor');
      fs.mkdirSync(collidingDir, { recursive: true });
      fs.writeFileSync(
        path.join(collidingDir, 'SKILL.md'),
        '---\nname: qa-auditor\ndescription: Duplicate skill name collision test entry.\n---\n',
      );
    });
    const { code, stdout } = runValidator(dir);
    assert.notEqual(code, 0);
    assert.match(stdout, /\[skills-parity\].*Skill name collision for "qa-auditor"/);
    fs.rmSync(dir, { recursive: true, force: true });
  });
});

describe('syncRootSkills generator and CLI (PLAY-074 AC #1 & #2)', () => {
  test('repairs drift, prunes orphans, and passes --check afterwards', () => {
    const dir = createSandboxCopy((root) => {
      fs.rmSync(path.join(root, 'skills', 'forms-rhf-zod'), { recursive: true, force: true });
      fs.mkdirSync(path.join(root, 'skills', 'orphan-skill'), { recursive: true });
      fs.writeFileSync(path.join(root, 'skills', 'orphan-skill', 'SKILL.md'), 'orphan\n');
      fs.writeFileSync(path.join(root, 'skills', 'qa-auditor', 'SKILL.md'), 'drifted\n');
    });

    const checkBefore = spawnSync(process.execPath, [SYNC_ROOT_SKILLS_CLI, '--check', '--root', dir], {
      encoding: 'utf8',
    });
    assert.equal(checkBefore.status, 1);

    const stats = syncRootSkills(dir);
    assert.equal(stats.skills.length, 17);
    assert.ok(stats.created >= 1);
    assert.ok(stats.updated >= 1);
    assert.ok(stats.removed >= 1);

    const checkAfter = spawnSync(process.execPath, [SYNC_ROOT_SKILLS_CLI, '--check', '--root', dir], {
      encoding: 'utf8',
    });
    assert.equal(checkAfter.status, 0, checkAfter.stdout + checkAfter.stderr);
    assert.deepEqual(checkRootSkillsParity(dir), []);

    fs.rmSync(dir, { recursive: true, force: true });
  });
});

describe('backward compatibility for .agents/skills/ init and sync (PLAY-074 AC #3)', () => {
  test('sync and init install .agents/skills/ cleanly without copying root skills/ into consumer repo', async () => {
    const syncTarget = fs.mkdtempSync(path.join(os.tmpdir(), 'compat-sync-'));
    fs.writeFileSync(path.join(syncTarget, 'package.json'), JSON.stringify({ name: 'compat-sync-app' }));

    const syncRes = await runPlaybookSync(syncTarget, {
      source: ROOT,
      stacks: ['react'],
      yes: true,
      initAgents: true,
    });
    assert.equal(syncRes.missingUpstream, 0);
    assert.ok(fs.existsSync(path.join(syncTarget, '.agents', 'skills', 'principal-engineer', 'SKILL.md')));
    assert.ok(fs.existsSync(path.join(syncTarget, '.agents', 'stacks', 'react', 'skills', 'forms-rhf-zod', 'SKILL.md')));
    assert.ok(!fs.existsSync(path.join(syncTarget, 'skills')), 'consumer sync must keep installing into .agents/, not root skills/');

    const initTarget = fs.mkdtempSync(path.join(os.tmpdir(), 'compat-init-'));
    fs.writeFileSync(path.join(initTarget, 'package.json'), JSON.stringify({ name: 'compat-init-app' }));
    await runInit(['--repo', initTarget, '--source', ROOT, '--yes', '--roles', '--no-board', '--stack', 'pwa']);
    assert.ok(fs.existsSync(path.join(initTarget, '.agents', 'skills', 'pm-orchestrator', 'SKILL.md')));
    assert.ok(fs.existsSync(path.join(initTarget, '.agents', 'stacks', 'pwa', 'skills', 'pwa-assets-audit', 'SKILL.md')));
    assert.ok(!fs.existsSync(path.join(initTarget, 'skills')), 'consumer init must preserve .agents/ layout');

    fs.rmSync(syncTarget, { recursive: true, force: true });
    fs.rmSync(initTarget, { recursive: true, force: true });
  });
});

describe('core skills standalone default vs tracked opt-in (PLAY-075)', () => {
  const CORE_SKILLS = [
    'pm-orchestrator',
    'principal-engineer',
    'qa-auditor',
    'product-designer',
    'market-researcher',
    'release-management',
    'code-level-ux-auditor',
  ];

  test('all 7 core SKILL.md files and mirrored skills/ explicitly separate Standalone Mode from Tracked Mode', () => {
    for (const skill of CORE_SKILLS) {
      const canonicalPath = path.join(ROOT, '.agents', 'skills', skill, 'SKILL.md');
      const mirrorPath = path.join(ROOT, 'skills', skill, 'SKILL.md');
      const content = fs.readFileSync(canonicalPath, 'utf8');
      const mirrorContent = fs.readFileSync(mirrorPath, 'utf8');

      assert.equal(mirrorContent, content, `skills/${skill}/SKILL.md must stay byte-identical to .agents/`);
      assert.match(content, /## Operating Mode: Standalone \(Default\) vs\. Tracked \(Opt-in\)/, `${skill} must declare Operating Mode section`);
      assert.match(content, /\*\*Standalone Mode \(Default\):\*\*/, `${skill} must define Standalone Mode (Default)`);
      assert.match(content, /\*\*Tracked Mode \(Opt-in when `backlog\/tasks\/` or `\.gripm\/` is present\):\*\*/, `${skill} must define Tracked Mode opt-in`);
      const proseWithoutCode = content.replace(/`[^`]*`/g, '');
      assert.ok(!/[—–]/.test(proseWithoutCode), `${skill} SKILL.md prose must not contain em-dash or en-dash`);
    }
  });

  test('qa-auditor and principal-engineer document taskless verification without TASK-ID', () => {
    for (const skill of ['qa-auditor', 'principal-engineer']) {
      const content = fs.readFileSync(path.join(ROOT, '.agents', 'skills', skill, 'SKILL.md'), 'utf8');
      assert.match(content, /npx -y @gripm\/playbook verify/, `${skill} must document npx -y @gripm/playbook verify`);
      assert.match(content, /npx -y @gripm\/playbook gate --diff/, `${skill} must document npx -y @gripm/playbook gate --diff`);
    }
  });

  test('mirrored skills/ contain zero escaping ../../ links and zero bare npx playbook invocations (PLAY-103)', () => {
    const skillsDir = path.join(ROOT, 'skills');
    for (const entry of fs.readdirSync(skillsDir, { withFileTypes: true })) {
      if (!entry.isDirectory()) continue;
      const skillPath = path.join(skillsDir, entry.name, 'SKILL.md');
      const content = fs.readFileSync(skillPath, 'utf8');
      assert.doesNotMatch(
        content,
        /\[[^\]]*\]\(\.\.\/\.\.\//,
        `skills/${entry.name}/SKILL.md must not contain escaping ../../ Markdown links`,
      );
      assert.doesNotMatch(
        content,
        /\bnpx\s+playbook\s+/,
        `skills/${entry.name}/SKILL.md must not contain bare "npx playbook " invocations`,
      );
    }
  });
});

describe('product discovery and architecture reference kits (PLAY-081)', () => {
  const EXPECTED_REFS = [
    { skill: 'pm-orchestrator', file: 'references/prd-lean-template.md' },
    { skill: 'pm-orchestrator', file: 'references/pre-mortem-matrix.md' },
    { skill: 'pm-orchestrator', file: 'references/adr-template.md' },
    { skill: 'market-researcher', file: 'references/opportunity-tree-jtbd.md' },
  ];

  test('all 4 on-demand reference templates exist, mirror into skills/, and are linked from concise SKILL.md (< 220 lines)', () => {
    for (const skill of ['pm-orchestrator', 'market-researcher']) {
      const skillContent = fs.readFileSync(path.join(ROOT, '.agents', 'skills', skill, 'SKILL.md'), 'utf8');
      const lineCount = skillContent.replace(/\r\n/g, '\n').split('\n').length;
      assert.ok(lineCount < 220, `${skill}/SKILL.md must stay under 220 lines (got ${lineCount})`);
    }

    for (const { skill, file } of EXPECTED_REFS) {
      const canonical = path.join(ROOT, '.agents', 'skills', skill, file);
      const mirror = path.join(ROOT, 'skills', skill, file);
      assert.ok(fs.existsSync(canonical), `missing canonical reference ${skill}/${file}`);
      assert.ok(fs.existsSync(mirror), `missing mirrored reference skills/${skill}/${file}`);

      const content = fs.readFileSync(canonical, 'utf8');
      assert.equal(fs.readFileSync(mirror, 'utf8'), content, `skills/${skill}/${file} must stay byte-identical to .agents/`);
      assert.ok(!/[—–]/.test(content.replace(/`[^`]*`/g, '')), `${skill}/${file} must not contain em-dash or en-dash`);

      const skillDoc = fs.readFileSync(path.join(ROOT, '.agents', 'skills', skill, 'SKILL.md'), 'utf8');
      assert.ok(skillDoc.includes(file), `${skill}/SKILL.md must link to ${file}`);
    }
  });

  test('manifest core, FALLBACK_CORE_FILES, and consumer sync include all 4 reference templates', async () => {
    const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, '.playbook-manifest.json'), 'utf8'));
    for (const { skill, file } of EXPECTED_REFS) {
      const rel = `.agents/skills/${skill}/${file}`;
      assert.ok(manifest.core.includes(rel), `.playbook-manifest.json core missing ${rel}`);
      assert.ok(FALLBACK_CORE_FILES.includes(rel), `FALLBACK_CORE_FILES missing ${rel}`);
    }

    const syncTarget = fs.mkdtempSync(path.join(os.tmpdir(), 'play-081-sync-'));
    fs.writeFileSync(path.join(syncTarget, 'package.json'), JSON.stringify({ name: 'play-081-consumer' }));
    try {
      const res = await runPlaybookSync(syncTarget, { source: ROOT, yes: true });
      assert.equal(res.missingUpstream, 0);
      for (const { skill, file } of EXPECTED_REFS) {
        assert.ok(
          fs.existsSync(path.join(syncTarget, '.agents', 'skills', skill, file)),
          `consumer sync must install .agents/skills/${skill}/${file}`,
        );
      }
    } finally {
      fs.rmSync(syncTarget, { recursive: true, force: true });
    }
  });
});
