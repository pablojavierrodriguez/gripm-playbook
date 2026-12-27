import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { runPlaybookSync } from '../scripts/sync-playbook.mjs';
import { readLock, sha256 } from '../scripts/lib/sync-classifier.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CURRENT_VERSION = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8')).version;

function createTempRepo(prefix) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  fs.writeFileSync(
    path.join(dir, 'package.json'),
    JSON.stringify({ name: 'consumer-upgrade-fixture', version: '1.0.0', scripts: { test: 'node -e "process.exit(0)"' } }, null, 2)
  );
  return dir;
}

test('upgrade N-1 -> N (lite consumer without --ci): preserves AGENTS.md, updates lockfile version, and does not inject CI templates', async () => {
  const repo = createTempRepo('playbook-upgrade-lite-');
  try {
    const customAgents = '# Project Agents\n\nCustom project instructions.\n';
    fs.writeFileSync(path.join(repo, 'AGENTS.md'), customAgents, 'utf8');
    fs.mkdirSync(path.join(repo, '.gripm'), { recursive: true });
    fs.writeFileSync(
      path.join(repo, '.gripm', 'playbook-lock.json'),
      JSON.stringify({
        playbook: '@gripm/playbook',
        ref: 'v3.3.0',
        version: '3.3.0',
        tier: 'lite',
        commitLanguage: 'en',
        methodology: 'kanban',
        harnesses: ['antigravity'],
        stacks: [],
        selection: {
          skills: [],
          scripts: ['verify', 'audit:ux', 'audit:repo', 'check:loc', 'validate:commit'],
          docs: [],
          rules: [],
        },
        files: {},
        customizations: [],
      }, null, 2),
      'utf8'
    );

    const result = await runPlaybookSync(repo, { source: ROOT, yes: true, history: false });
    assert.equal(result.protected, 0);
    assert.equal(fs.readFileSync(path.join(repo, 'AGENTS.md'), 'utf8'), customAgents);
    assert.equal(fs.existsSync(path.join(repo, 'templates', 'ci-pr-template.yml')), false);
    assert.equal(fs.existsSync(path.join(repo, 'templates', 'ci-release-template.yml')), false);

    const lock = readLock(repo);
    assert.equal(lock.version, CURRENT_VERSION);
    assert.equal(lock.playbook, '@gripm/playbook');
    assert.ok(!JSON.stringify(lock).includes(os.homedir()), 'lockfile must never leak local home paths');
  } finally {
    process.exitCode = 0;
    fs.rmSync(repo, { recursive: true, force: true });
  }
});

test('upgrade N-1 -> N (consumer with existing CI template): updates CI templates and protects user customizations', async () => {
  const repo = createTempRepo('playbook-upgrade-ci-');
  try {
    fs.mkdirSync(path.join(repo, 'templates'), { recursive: true });
    fs.mkdirSync(path.join(repo, '.gripm'), { recursive: true });
    const oldTemplate = 'name: Release\n# old canonical v3.3.0\n';
    const customTemplate = 'name: Release\n# user customized\n';
    fs.writeFileSync(path.join(repo, 'templates', 'ci-release-template.yml'), customTemplate, 'utf8');
    fs.writeFileSync(
      path.join(repo, '.gripm', 'playbook-lock.json'),
      JSON.stringify({
        playbook: '@gripm/playbook',
        ref: 'v3.3.0',
        version: '3.3.0',
        tier: 'lite',
        commitLanguage: 'en',
        methodology: 'kanban',
        harnesses: ['antigravity'],
        stacks: [],
        selection: {
          skills: [],
          scripts: ['verify'],
          docs: [],
          rules: [],
        },
        files: {
          'templates/ci-release-template.yml': sha256(oldTemplate),
        },
        customizations: [],
      }, null, 2),
      'utf8'
    );

    const result = await runPlaybookSync(repo, { source: ROOT, yes: true, history: false });
    assert.equal(result.protected, 1, 'customized CI template must be protected during upgrade');
    assert.equal(fs.readFileSync(path.join(repo, 'templates', 'ci-release-template.yml'), 'utf8'), customTemplate);
    assert.equal(fs.existsSync(path.join(repo, 'templates', 'ci-pr-template.yml')), true, 'new PR CI template should sync when CI templates are opted in');

    const lock = readLock(repo);
    assert.equal(lock.version, CURRENT_VERSION);
    assert.ok(lock.customizations.includes('templates/ci-release-template.yml'));
  } finally {
    process.exitCode = 0;
    fs.rmSync(repo, { recursive: true, force: true });
  }
});
