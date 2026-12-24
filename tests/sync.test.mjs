import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { classifyLocalFile, findOrphanedFiles, runPlaybookSync } from '../scripts/sync-playbook.mjs';
import { pruneLegacyScripts } from '../scripts/lib/sync-classifier.mjs';

/**
 * The canonicity decision table. These are the cases that determine whether a
 * user's edits survive a sync, so they are pinned explicitly.
 */
describe('classifyLocalFile', () => {
  test('a file byte-identical to what we installed is managed', () => {
    assert.equal(classifyLocalFile({
      localHash: 'aaa', knownHash: 'aaa', wasCustomization: false,
    }), 'managed');
  });

  test('a file that diverged from what we installed is a customization', () => {
    assert.equal(classifyLocalFile({
      localHash: 'bbb', knownHash: 'aaa', wasCustomization: false,
    }), 'customization');
  });

  test('a previously recorded customization stays a customization', () => {
    assert.equal(classifyLocalFile({
      localHash: 'bbb', knownHash: 'bbb', wasCustomization: true,
    }), 'customization');
  });

  test('with no baseline the verdict is unknown and needs evidence', () => {
    assert.equal(classifyLocalFile({
      localHash: 'aaa', knownHash: undefined, wasCustomization: false,
    }), 'unknown');
  });

  test('a recorded customization wins even when its hash matches the baseline', () => {
    // Regression guard: recording the local hash of a protected file used to
    // make the next sync treat it as managed and overwrite it silently.
    assert.equal(classifyLocalFile({
      localHash: 'aaa', knownHash: 'aaa', wasCustomization: true,
    }), 'customization');
  });
});

describe('findOrphanedFiles', () => {
  const makeProject = (files) => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'playbook-orphans-'));
    for (const [rel, content] of Object.entries(files)) {
      const abs = path.join(dir, rel);
      fs.mkdirSync(path.dirname(abs), { recursive: true });
      fs.writeFileSync(abs, content, 'utf8');
    }
    return dir;
  };

  test('reports framework files that are no longer in the plan', () => {
    const dir = makeProject({
      '.agents/TEAM_PLAYBOOK.md': 'x',
      '.agents/skills/principal-engineer/SKILL.md': 'x',
      '.agents/skills/legacy-vertical/SKILL.md': 'x',
      'README.md': 'not ours',
    });

    const orphans = findOrphanedFiles(dir, [
      '.agents/TEAM_PLAYBOOK.md',
      '.agents/skills/principal-engineer/SKILL.md',
    ]);

    assert.deepEqual(orphans, ['.agents/skills/legacy-vertical/SKILL.md']);
    fs.rmSync(dir, { recursive: true, force: true });
  });

  test('returns nothing for a project without .agents', () => {
    const dir = makeProject({ 'main.go': 'package main' });
    assert.deepEqual(findOrphanedFiles(dir, []), []);
    fs.rmSync(dir, { recursive: true, force: true });
  });

  test('never reports files outside .agents', () => {
    const dir = makeProject({ '.agents/STATE_MACHINE.md': 'x', 'docs/notes.md': 'x' });
    assert.deepEqual(findOrphanedFiles(dir, ['.agents/STATE_MACHINE.md']), []);
    fs.rmSync(dir, { recursive: true, force: true });
  });

  test('ignores project-specific files when lockfile is present', () => {
    const dir = makeProject({
      '.agents/TEAM_PLAYBOOK.md': 'x',
      '.agents/skills/principal-engineer/SKILL.md': 'x',
      '.agents/skills/my-project-tool/SKILL.md': 'x',
      '.agents/rules/custom-rule.md': 'x',
    });

    const orphans = findOrphanedFiles(
      dir,
      ['.agents/TEAM_PLAYBOOK.md', '.agents/skills/principal-engineer/SKILL.md'],
      {
        '.agents/TEAM_PLAYBOOK.md': 'h1',
        '.agents/skills/principal-engineer/SKILL.md': 'h2',
      }
    );

    assert.deepEqual(orphans, []);
    fs.rmSync(dir, { recursive: true, force: true });
  });

  test('reports a previously locked file that was removed from the plan', () => {
    const dir = makeProject({
      '.agents/TEAM_PLAYBOOK.md': 'x',
      '.agents/skills/removed-skill/SKILL.md': 'x',
      '.agents/skills/my-project-tool/SKILL.md': 'x',
    });

    const orphans = findOrphanedFiles(
      dir,
      ['.agents/TEAM_PLAYBOOK.md'],
      {
        '.agents/TEAM_PLAYBOOK.md': 'h1',
        '.agents/skills/removed-skill/SKILL.md': 'h2',
      }
    );

    assert.deepEqual(orphans, ['.agents/skills/removed-skill/SKILL.md']);
    fs.rmSync(dir, { recursive: true, force: true });
  });
});

describe('runPlaybookSync with local source', () => {
  test('syncs files from a local source directory without hitting GitHub', async () => {
    const srcDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pb-src-'));
    const targetDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pb-target-'));

    // Setup source with manifest and test file
    const manifest = {
      version: '2.2.2',
      core: ['.agents/STATE_MACHINE.md', '.agents/TEAM_PLAYBOOK.md'],
    };
    fs.writeFileSync(path.join(srcDir, '.playbook-manifest.json'), JSON.stringify(manifest), 'utf8');
    fs.mkdirSync(path.join(srcDir, '.agents'), { recursive: true });
    fs.writeFileSync(path.join(srcDir, '.agents/STATE_MACHINE.md'), '# State Machine Local', 'utf8');
    fs.writeFileSync(path.join(srcDir, '.agents/TEAM_PLAYBOOK.md'), '# Team Playbook Local', 'utf8');

    const result = await runPlaybookSync(targetDir, {
      source: srcDir,
      yes: true,
    });

    assert.equal(result.created, 2);
    assert.equal(result.ref, 'local');
    assert.equal(fs.readFileSync(path.join(targetDir, '.agents/STATE_MACHINE.md'), 'utf8'), '# State Machine Local');
    assert.equal(fs.readFileSync(path.join(targetDir, '.agents/TEAM_PLAYBOOK.md'), 'utf8'), '# Team Playbook Local');

    const lockFile = fs.existsSync(path.join(targetDir, '.gripm', 'playbook-lock.json'))
      ? path.join(targetDir, '.gripm', 'playbook-lock.json')
      : path.join(targetDir, '.playbook-lock.json');
    const lock = JSON.parse(fs.readFileSync(lockFile, 'utf8'));
    assert.equal(lock.ref, 'local');
    assert.equal(lock.version, '2.2.2');
    assert.ok(lock.files['.agents/STATE_MACHINE.md']);

    fs.rmSync(srcDir, { recursive: true, force: true });
    fs.rmSync(targetDir, { recursive: true, force: true });
  });

  test('supports optional script selection including audit:repo without imposing them', async () => {
    const srcDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pb-src-scripts-'));
    const targetDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pb-tgt-scripts-'));

    const manifest = {
      version: '2.8.0',
      core: ['.agents/STATE_MACHINE.md', '.agents/TEAM_PLAYBOOK.md'],
    };
    fs.writeFileSync(path.join(srcDir, '.playbook-manifest.json'), JSON.stringify(manifest), 'utf8');
    fs.mkdirSync(path.join(srcDir, '.agents'), { recursive: true });
    fs.writeFileSync(path.join(srcDir, '.agents/STATE_MACHINE.md'), '# State Machine Local', 'utf8');
    fs.writeFileSync(path.join(srcDir, '.agents/TEAM_PLAYBOOK.md'), '# Team Playbook Local', 'utf8');

    const result = await runPlaybookSync(targetDir, {
      source: srcDir,
      yes: true,
      selection: {
        skills: ['qa-auditor'],
        scripts: ['audit:repo', 'audit:repo:strict'],
        docs: [],
      },
    });

    assert.equal(result.created, 2);

    const lockFile = path.join(targetDir, '.gripm', 'playbook-lock.json');
    const lock = JSON.parse(fs.readFileSync(lockFile, 'utf8'));
    assert.deepEqual(lock.selection.scripts, ['audit:repo', 'audit:repo:strict']);

    fs.rmSync(srcDir, { recursive: true, force: true });
    fs.rmSync(targetDir, { recursive: true, force: true });
  });

  test('consumer sync with --source never copies scripts/ unless --install-scripts (PLAY-057)', async () => {
    const srcDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pb-src-scripts-'));
    const targetDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pb-tgt-consumer-'));

    // Setup source with manifest containing scripts and core docs
    const manifest = {
      version: '2.8.0',
      core: ['.agents/STATE_MACHINE.md', 'scripts/gate-qa.mjs', 'scripts/lib/pyramid.mjs'],
    };
    fs.writeFileSync(path.join(srcDir, '.playbook-manifest.json'), JSON.stringify(manifest), 'utf8');
    fs.mkdirSync(path.join(srcDir, '.agents'), { recursive: true });
    fs.mkdirSync(path.join(srcDir, 'scripts', 'lib'), { recursive: true });
    fs.writeFileSync(path.join(srcDir, '.agents/STATE_MACHINE.md'), '# State Machine Local', 'utf8');
    fs.writeFileSync(path.join(srcDir, 'scripts/gate-qa.mjs'), '// gate-qa script', 'utf8');
    fs.writeFileSync(path.join(srcDir, 'scripts/lib/pyramid.mjs'), '// pyramid script', 'utf8');

    // Consumer repo has package.json with another name (e.g. consumer-project)
    fs.writeFileSync(path.join(targetDir, 'package.json'), JSON.stringify({ name: 'consumer-project' }), 'utf8');

    // Sync without --install-scripts
    const result = await runPlaybookSync(targetDir, {
      source: srcDir,
      yes: true,
    });

    assert.equal(result.created, 1);
    assert.ok(fs.existsSync(path.join(targetDir, '.agents/STATE_MACHINE.md')));
    assert.equal(fs.existsSync(path.join(targetDir, 'scripts/gate-qa.mjs')), false, 'scripts must not be copied to consumer');
    assert.equal(fs.existsSync(path.join(targetDir, 'scripts/lib/pyramid.mjs')), false, 'scripts/lib must not be copied to consumer');

    // Now test pruning of existing legacy scripts
    fs.mkdirSync(path.join(targetDir, 'scripts', 'lib'), { recursive: true });
    fs.writeFileSync(path.join(targetDir, 'scripts/gate-qa.mjs'), '// gate-qa script', 'utf8');
    fs.writeFileSync(path.join(targetDir, 'scripts/lib/pyramid.mjs'), '// pyramid script', 'utf8');
    assert.ok(fs.existsSync(path.join(targetDir, 'scripts/gate-qa.mjs')));

    await runPlaybookSync(targetDir, {
      source: srcDir,
      yes: true,
    });

    assert.equal(fs.existsSync(path.join(targetDir, 'scripts/gate-qa.mjs')), false, 'legacy scripts must be pruned');
    assert.equal(fs.existsSync(path.join(targetDir, 'scripts/lib/pyramid.mjs')), false, 'legacy scripts/lib must be pruned');

    fs.rmSync(srcDir, { recursive: true, force: true });
    fs.rmSync(targetDir, { recursive: true, force: true });
  });

  test('records local bundle package.json version when manifest.version is missing (PLAY-087)', async () => {
    const srcDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pb-src-pkgver-'));
    const targetDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pb-tgt-pkgver-'));

    try {
      fs.writeFileSync(path.join(srcDir, 'package.json'), JSON.stringify({ name: '@gripm/playbook', version: '2.11.0' }), 'utf8');
      fs.writeFileSync(
        path.join(srcDir, '.playbook-manifest.json'),
        JSON.stringify({ core: ['.agents/STATE_MACHINE.md'] }),
        'utf8',
      );
      fs.mkdirSync(path.join(srcDir, '.agents'), { recursive: true });
      fs.writeFileSync(path.join(srcDir, '.agents/STATE_MACHINE.md'), '# State Machine Local', 'utf8');

      await runPlaybookSync(targetDir, { source: srcDir, yes: true });

      const lock = JSON.parse(fs.readFileSync(path.join(targetDir, '.gripm', 'playbook-lock.json'), 'utf8'));
      assert.equal(lock.version, '2.11.0');
    } finally {
      fs.rmSync(srcDir, { recursive: true, force: true });
      fs.rmSync(targetDir, { recursive: true, force: true });
    }
  });

  test('prefers local bundle package.json version over stale manifest.version (PLAY-087)', async () => {
    const srcDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pb-src-drift-'));
    const targetDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pb-tgt-drift-'));

    try {
      fs.writeFileSync(path.join(srcDir, 'package.json'), JSON.stringify({ name: '@gripm/playbook', version: '2.11.0' }), 'utf8');
      fs.writeFileSync(
        path.join(srcDir, '.playbook-manifest.json'),
        JSON.stringify({ version: '2.10.0', core: ['.agents/STATE_MACHINE.md'] }),
        'utf8',
      );
      fs.mkdirSync(path.join(srcDir, '.agents'), { recursive: true });
      fs.writeFileSync(path.join(srcDir, '.agents/STATE_MACHINE.md'), '# State Machine Local', 'utf8');

      await runPlaybookSync(targetDir, { source: srcDir, yes: true });

      const lock = JSON.parse(fs.readFileSync(path.join(targetDir, '.gripm', 'playbook-lock.json'), 'utf8'));
      assert.equal(lock.version, '2.11.0');
    } finally {
      fs.rmSync(srcDir, { recursive: true, force: true });
      fs.rmSync(targetDir, { recursive: true, force: true });
    }
  });

  test('pruneLegacyScripts cleans extract-release-notes, antigravity-plugin, diff-verify, and physical-hit-test (PLAY-105)', () => {
    const bundleDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pb-bundle-prune-'));
    const targetDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pb-target-prune-'));

    try {
      const legacyFiles = [
        'scripts/extract-release-notes.mjs',
        'scripts/lib/antigravity-plugin.mjs',
        'scripts/lib/diff-verify.mjs',
        'scripts/lib/physical-hit-test.mjs',
        'scripts/lib/future-manifest-helper.mjs',
      ];
      fs.writeFileSync(
        path.join(bundleDir, '.playbook-manifest.json'),
        JSON.stringify({ core: legacyFiles }),
        'utf8',
      );
      for (const rel of legacyFiles) {
        const content = `// canonical ${rel}\n`;
        const bFull = path.join(bundleDir, rel);
        const tFull = path.join(targetDir, rel);
        fs.mkdirSync(path.dirname(bFull), { recursive: true });
        fs.mkdirSync(path.dirname(tFull), { recursive: true });
        fs.writeFileSync(bFull, content, 'utf8');
        fs.writeFileSync(tFull, content, 'utf8');
      }

      const removed = pruneLegacyScripts(targetDir, {}, new Set(), bundleDir);
      for (const rel of legacyFiles) {
        assert.ok(removed.includes(rel), `expected ${rel} to be pruned`);
        assert.equal(fs.existsSync(path.join(targetDir, rel)), false, `${rel} must be removed from disk`);
      }
    } finally {
      fs.rmSync(bundleDir, { recursive: true, force: true });
      fs.rmSync(targetDir, { recursive: true, force: true });
    }
  });

  test('writes portable playbook reference in .gripm/playbook-lock.json (never absolute user paths, PLAY-114)', async () => {
    const { writeLockFile, readLock, normalizeLockPlaybook } = await import('../scripts/lib/sync-classifier.mjs');
    assert.equal(normalizeLockPlaybook('/home/dev/repo/node_modules/@gripm/playbook'), '@gripm/playbook');
    assert.equal(normalizeLockPlaybook('C:\\Users\\dev\\node_modules\\@gripm\\playbook'), '@gripm/playbook');
    assert.equal(normalizeLockPlaybook('pablojavierrodriguez/gripm-playbook'), 'pablojavierrodriguez/gripm-playbook');

    const targetDir = fs.mkdtempSync(path.join(os.tmpdir(), 'playbook-lock-portable-'));
    try {
      const repoRoot = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
      writeLockFile(targetDir, {
        remote: repoRoot,
        ref: 'local',
        manifest: { version: '3.1.1' },
        resolvedTier: null,
        resolvedCommitLanguage: null,
        resolvedHarnesses: null,
        stacks: [],
        activeSelection: { skills: null, scripts: null, docs: null },
        nextLockFiles: {},
        nextCustomizations: new Set(),
      });
      const lock = readLock(targetDir);
      assert.equal(lock.playbook, '@gripm/playbook');
      assert.doesNotMatch(lock.playbook, /^\/|^[A-Za-z]:\\/);
    } finally {
      fs.rmSync(targetDir, { recursive: true, force: true });
    }
  });

  test('--methodology kanban omits SPRINT_SPEC_TEMPLATE.md and persists methodology in lockfile (PLAY-117)', async () => {
    const { readLock } = await import('../scripts/lib/sync-classifier.mjs');
    const sourceDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pb-src-meth-'));
    const kanbanTarget = fs.mkdtempSync(path.join(os.tmpdir(), 'pb-tgt-kanban-'));
    const scrumTarget = fs.mkdtempSync(path.join(os.tmpdir(), 'pb-tgt-scrum-'));
    try {
      const files = [
        '.agents/STATE_MACHINE.md',
        'docs/sprints/SPRINT_SPEC_TEMPLATE.md',
        'docs/DOMAIN_TEMPLATE.md',
      ];
      fs.writeFileSync(path.join(sourceDir, '.playbook-manifest.json'), JSON.stringify({ version: '3.1.1', core: files, stacks: {} }));
      for (const rel of files) {
        const full = path.join(sourceDir, rel);
        fs.mkdirSync(path.dirname(full), { recursive: true });
        fs.writeFileSync(full, `# ${rel}\n`, 'utf8');
      }

      await runPlaybookSync(kanbanTarget, { source: sourceDir, yes: true, methodology: 'kanban' });
      assert.equal(fs.existsSync(path.join(kanbanTarget, 'docs/sprints/SPRINT_SPEC_TEMPLATE.md')), false);
      assert.equal(fs.existsSync(path.join(kanbanTarget, 'docs/DOMAIN_TEMPLATE.md')), true);
      assert.equal(readLock(kanbanTarget).methodology, 'kanban');

      await runPlaybookSync(scrumTarget, { source: sourceDir, yes: true, methodology: 'scrum' });
      assert.equal(fs.existsSync(path.join(scrumTarget, 'docs/sprints/SPRINT_SPEC_TEMPLATE.md')), true);
      assert.equal(readLock(scrumTarget).methodology, 'scrum');
    } finally {
      fs.rmSync(sourceDir, { recursive: true, force: true });
      fs.rmSync(kanbanTarget, { recursive: true, force: true });
      fs.rmSync(scrumTarget, { recursive: true, force: true });
    }
  });
});
