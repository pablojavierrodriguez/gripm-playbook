import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { detectStacks, getStackChoices } from '../scripts/lib/adapters.mjs';
import { FALLBACK_STACKS, runPlaybookSync } from '../scripts/sync-playbook.mjs';
import { runInit } from '../scripts/init.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function makeTempDir(prefix = 'pb-stacks-') {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

const NEW_STACKS = [
  { pack: 'nextjs', skill: 'nextjs-app-router' },
  { pack: 'typescript-strict', skill: 'typescript-strict' },
  { pack: 'node-api', skill: 'node-api' },
  { pack: 'testing', skill: 'testing-patterns' },
  { pack: 'python-api', skill: 'python-api' },
];

describe('Market Stack Packs catalog and parity (PLAY-077)', () => {
  test('manifest and FALLBACK_STACKS declare all 8 stack packs in parity and files exist on disk', () => {
    const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, '.playbook-manifest.json'), 'utf8'));
    const expectedPacks = ['react', 'nextjs', 'typescript-strict', 'node-api', 'testing', 'python-api', 'mobile', 'pwa'];

    assert.deepEqual(Object.keys(manifest.stacks).sort(), [...expectedPacks].sort());
    assert.deepEqual(Object.keys(FALLBACK_STACKS).sort(), [...expectedPacks].sort());

    for (const pack of expectedPacks) {
      assert.deepEqual(FALLBACK_STACKS[pack], manifest.stacks[pack].files, `FALLBACK_STACKS[${pack}] drifted from manifest`);
      for (const rel of manifest.stacks[pack].files) {
        const abs = path.join(ROOT, rel);
        assert.ok(fs.existsSync(abs), `Missing stack file on disk: ${rel}`);
        if (rel.endsWith('.md')) {
          const content = fs.readFileSync(abs, 'utf8');
          assert.ok(!/[—–]/.test(content), `${rel} must not contain em-dash or en-dash`);
        }
      }
    }

    const choices = getStackChoices(manifest.stacks);
    assert.equal(choices.length, expectedPacks.length);
  });

  test('all 5 new stack skills are mirrored into root skills/<name>/SKILL.md', () => {
    for (const { pack, skill } of NEW_STACKS) {
      const canonical = path.join(ROOT, '.agents', 'stacks', pack, 'skills', skill, 'SKILL.md');
      const mirror = path.join(ROOT, 'skills', skill, 'SKILL.md');
      assert.ok(fs.existsSync(canonical), `Missing canonical skill ${canonical}`);
      assert.ok(fs.existsSync(mirror), `Missing root skill mirror ${mirror}`);
      assert.equal(fs.readFileSync(mirror, 'utf8'), fs.readFileSync(canonical, 'utf8'));
    }
  });
});

describe('Stack auto-detection from dependencies and repository files (PLAY-077 AC #2)', () => {
  test('detects nextjs, typescript-strict, node-api, and testing from package.json deps while preserving react/mobile/pwa', () => {
    assert.deepEqual(detectStacks({}), []);
    assert.ok(detectStacks({ next: '^15.0.0', react: '^19.0.0' }).includes('nextjs'));
    assert.ok(detectStacks({ next: '^15.0.0', react: '^19.0.0' }).includes('react'));
    assert.ok(detectStacks({ typescript: '^5.6.0' }).includes('typescript-strict'));

    for (const fw of ['express', 'fastify', '@nestjs/core', 'hono', 'koa']) {
      assert.ok(detectStacks({ [fw]: '^1.0.0' }).includes('node-api'), `expected node-api for ${fw}`);
    }

    for (const tester of ['vitest', 'jest', '@playwright/test', 'playwright', '@testing-library/react']) {
      assert.ok(detectStacks({ [tester]: '^1.0.0' }).includes('testing'), `expected testing for ${tester}`);
    }

    assert.ok(detectStacks({ '@capacitor/core': '^6.0.0' }).includes('mobile'));
    assert.ok(detectStacks({ 'vite-plugin-pwa': '^0.20.0' }).includes('pwa'));
  });

  test('detects stacks from repository config files (next.config.*, tsconfig.json, vitest/playwright config, pyproject.toml, requirements.txt)', (t) => {
    const dirs = [];
    const makeRepo = (files) => {
      const dir = makeTempDir('pb-detect-files-');
      dirs.push(dir);
      for (const [rel, content] of Object.entries(files)) {
        const abs = path.join(dir, rel);
        fs.mkdirSync(path.dirname(abs), { recursive: true });
        fs.writeFileSync(abs, content, 'utf8');
      }
      return dir;
    };
    t.after(() => {
      for (const dir of dirs) fs.rmSync(dir, { recursive: true, force: true });
    });

    const emptyRepo = makeRepo({});
    assert.deepEqual(detectStacks({}, emptyRepo), []);

    const nextTsRepo = makeRepo({ 'next.config.mjs': 'export default {};\n', 'tsconfig.json': '{}\n' });
    assert.deepEqual(detectStacks({}, nextTsRepo), ['nextjs', 'typescript-strict']);

    const playwrightRepo = makeRepo({ 'playwright.config.ts': 'export default {};\n' });
    assert.deepEqual(detectStacks({}, playwrightRepo), ['testing']);

    const pyprojectRepo = makeRepo({ 'pyproject.toml': '[project]\nname = "fastapi-app"\ndependencies = ["fastapi"]\n' });
    assert.deepEqual(detectStacks({}, pyprojectRepo), ['python-api']);

    const reqTxtRepo = makeRepo({ 'requirements.txt': 'fastapi==0.115.0\nuvicorn==0.30.0\n' });
    assert.deepEqual(detectStacks({}, reqTxtRepo), ['python-api']);

    const pipfileRepo = makeRepo({ Pipfile: '[packages]\nfastapi = "*"\n' });
    assert.deepEqual(detectStacks({}, pipfileRepo), ['python-api']);
  });
});

describe('Stack sync and init installation for all new stack packs (PLAY-077 AC #1, #2, #4)', () => {
  test('runPlaybookSync installs STACK.md and SKILL.md for all 5 new stack packs', async (t) => {
    const target = makeTempDir('pb-sync-new-stacks-');
    t.after(() => fs.rmSync(target, { recursive: true, force: true }));
    fs.writeFileSync(path.join(target, 'package.json'), JSON.stringify({ name: 'multi-stack-app' }), 'utf8');

    const res = await runPlaybookSync(target, {
      source: ROOT,
      stacks: NEW_STACKS.map((s) => s.pack),
      yes: true,
      initAgents: true,
    });

    assert.equal(res.missingUpstream, 0);
    for (const { pack, skill } of NEW_STACKS) {
      assert.ok(fs.existsSync(path.join(target, '.agents', 'stacks', pack, 'STACK.md')), `missing STACK.md for ${pack}`);
      assert.ok(
        fs.existsSync(path.join(target, '.agents', 'stacks', pack, 'skills', skill, 'SKILL.md')),
        `missing SKILL.md for ${pack}/${skill}`,
      );
    }
  });

  test('runInit auto-detects and installs python-api in a Python repo without package.json', async (t) => {
    const pyRepo = makeTempDir('pb-init-python-');
    t.after(() => fs.rmSync(pyRepo, { recursive: true, force: true }));
    fs.writeFileSync(path.join(pyRepo, 'pyproject.toml'), '[project]\nname = "billing-api"\n', 'utf8');

    await runInit(['--repo', pyRepo, '--source', ROOT, '--yes', '--no-board']);

    assert.ok(fs.existsSync(path.join(pyRepo, '.agents', 'stacks', 'python-api', 'STACK.md')));
    assert.ok(fs.existsSync(path.join(pyRepo, '.agents', 'stacks', 'python-api', 'skills', 'python-api', 'SKILL.md')));
    assert.ok(!fs.existsSync(path.join(pyRepo, '.agents', 'stacks', 'react', 'STACK.md')));
  });

  test('runInit auto-detects nextjs, typescript-strict, node-api, and testing from repo signals', async (t) => {
    const fullRepo = makeTempDir('pb-init-fullstack-');
    t.after(() => fs.rmSync(fullRepo, { recursive: true, force: true }));
    fs.writeFileSync(
      path.join(fullRepo, 'package.json'),
      JSON.stringify({
        name: 'fullstack-app',
        dependencies: { next: '^15.0.0', react: '^19.0.0', fastify: '^5.0.0' },
        devDependencies: { typescript: '^5.6.0', vitest: '^2.0.0' },
      }),
      'utf8',
    );
    fs.writeFileSync(path.join(fullRepo, 'tsconfig.json'), '{}\n', 'utf8');

    await runInit(['--repo', fullRepo, '--source', ROOT, '--yes', '--no-board']);

    for (const pack of ['react', 'nextjs', 'typescript-strict', 'node-api', 'testing']) {
      assert.ok(fs.existsSync(path.join(fullRepo, '.agents', 'stacks', pack, 'STACK.md')), `expected auto-installed ${pack}`);
    }
    assert.ok(!fs.existsSync(path.join(fullRepo, '.agents', 'stacks', 'python-api', 'STACK.md')));
  });
});
