import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { readLock } from '../scripts/lib/sync-classifier.mjs';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const INIT_CLI = path.join(REPO_ROOT, 'scripts', 'init.mjs');

function makeTempRepo(prefix, pkg = { name: 'minimal-app' }) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  if (pkg) {
    fs.writeFileSync(path.join(dir, 'package.json'), JSON.stringify(pkg, null, 2), 'utf8');
  }
  return dir;
}

describe('PLAY-118: Minimalist deterministic init default and clean opt-in flags', () => {
  test('default init --yes installs minimalist AGENTS.md + deterministic scripts without board, sprints, roles, or CI', (t) => {
    const tmp = makeTempRepo('pb-min-default-', { name: 'min-default-app', dependencies: { react: '^19.0.0' } });
    t.after(() => fs.rmSync(tmp, { recursive: true, force: true }));

    const res = spawnSync(process.execPath, [INIT_CLI, '--repo', tmp, '--source', REPO_ROOT, '--yes'], { encoding: 'utf8' });
    assert.equal(res.status, 0, res.stderr || res.stdout);

    // Minimal AGENTS.md (< 80 lines) + auto-detected react stack pack
    const agents = fs.readFileSync(path.join(tmp, 'AGENTS.md'), 'utf8');
    assert.ok(agents.split('\n').length < 80, `Expected minimal AGENTS.md < 80 lines, got ${agents.split('\n').length}`);
    assert.match(agents, /Governance Tier: lite/);
    assert.ok(fs.existsSync(path.join(tmp, '.agents/stacks/react/STACK.md')));

    // Deterministic verification scripts pin @gripm/playbook@<version> when not installed locally (B1/N1)
    const pkg = JSON.parse(fs.readFileSync(path.join(tmp, 'package.json'), 'utf8'));
    assert.match(pkg.scripts.verify, /^npx -y @gripm\/playbook@\d+\.\d+\.\d+ verify$/);
    assert.match(pkg.scripts['audit:ux'], /^npx -y @gripm\/playbook@\d+\.\d+\.\d+ audit$/);
    assert.match(pkg.scripts['audit:repo'], /^npx -y @gripm\/playbook@\d+\.\d+\.\d+ audit-repo$/);
    assert.match(pkg.scripts['check:loc'], /^npx -y @gripm\/playbook@\d+\.\d+\.\d+ check-loc$/);
    assert.match(pkg.scripts['validate:commit'], /^npx -y @gripm\/playbook@\d+\.\d+\.\d+ validate-commit$/);
    assert.equal(pkg.scripts['gate:qa'], undefined);
    assert.equal(pkg.scripts['gate:review'], undefined);

    // Zero board, zero sprints, zero heavy role skills/agents/workflows, zero CI workflow or templates
    assert.ok(!fs.existsSync(path.join(tmp, '.gripm/config.json')));
    assert.ok(!fs.existsSync(path.join(tmp, 'backlog/tasks')));
    assert.ok(!fs.existsSync(path.join(tmp, 'docs/sprints/SPRINT_SPEC_TEMPLATE.md')));
    assert.ok(!fs.existsSync(path.join(tmp, '.agents/skills/pm-orchestrator')));
    assert.ok(!fs.existsSync(path.join(tmp, '.agents/agents')), 'minimalist default must not install orphan .agents/agents/*.md without --roles');
    assert.ok(!fs.existsSync(path.join(tmp, '.agents/workflows/discover.md')));
    assert.ok(!fs.existsSync(path.join(tmp, '.github/workflows/gripm-audit.yml')));
    assert.ok(!fs.existsSync(path.join(tmp, 'templates/ci-pr-template.yml')), 'minimalist default must not install templates/ci-pr-template.yml without --ci');
    assert.ok(!fs.existsSync(path.join(tmp, 'templates/ci-release-template.yml')), 'minimalist default must not install templates/ci-release-template.yml without --ci');

    const lock = readLock(tmp);
    assert.equal(lock.tier, 'lite');
    assert.equal(lock.methodology, 'kanban');
    assert.deepEqual(lock.selection.skills, []);
  });

  test('--board enables Tracked Mode (.gripm/config.json, backlog/tasks/, gate:qa, gate:review)', (t) => {
    const tmp = makeTempRepo('pb-opt-board-');
    t.after(() => fs.rmSync(tmp, { recursive: true, force: true }));

    const res = spawnSync(process.execPath, [INIT_CLI, '--repo', tmp, '--source', REPO_ROOT, '--board', '--yes'], { encoding: 'utf8' });
    assert.equal(res.status, 0, res.stderr || res.stdout);

    assert.ok(fs.existsSync(path.join(tmp, '.gripm/config.json')));
    assert.ok(fs.existsSync(path.join(tmp, 'backlog/tasks')));
    const cfg = JSON.parse(fs.readFileSync(path.join(tmp, '.gripm/config.json'), 'utf8'));
    assert.equal(cfg.tier, 'standard');

    const pkg = JSON.parse(fs.readFileSync(path.join(tmp, 'package.json'), 'utf8'));
    assert.match(pkg.scripts['gate:qa'], /^npx -y @gripm\/playbook@\d+\.\d+\.\d+ gate$/);
    assert.match(pkg.scripts['gate:review'], /^npx -y @gripm\/playbook@\d+\.\d+\.\d+ review$/);
    assert.ok(!fs.existsSync(path.join(tmp, 'docs/sprints/SPRINT_SPEC_TEMPLATE.md')));
    assert.ok(!fs.existsSync(path.join(tmp, '.agents/skills/pm-orchestrator')));
  });

  test('--sprints enables Scrum methodology and installs SPRINT_SPEC_TEMPLATE.md', (t) => {
    const tmp = makeTempRepo('pb-opt-sprints-');
    t.after(() => fs.rmSync(tmp, { recursive: true, force: true }));

    const res = spawnSync(process.execPath, [INIT_CLI, '--repo', tmp, '--source', REPO_ROOT, '--sprints', '--yes'], { encoding: 'utf8' });
    assert.equal(res.status, 0, res.stderr || res.stdout);

    assert.ok(fs.existsSync(path.join(tmp, 'docs/sprints/SPRINT_SPEC_TEMPLATE.md')));
    const lock = readLock(tmp);
    assert.equal(lock.methodology, 'scrum');
  });

  test('--roles installs all 7 core role skills and 6 slash commands', (t) => {
    const tmp = makeTempRepo('pb-opt-roles-');
    t.after(() => fs.rmSync(tmp, { recursive: true, force: true }));

    const res = spawnSync(process.execPath, [
      INIT_CLI, '--repo', tmp, '--source', REPO_ROOT, '--roles', '--harness', 'claude,antigravity', '--yes',
    ], { encoding: 'utf8' });
    assert.equal(res.status, 0, res.stderr || res.stdout);

    for (const skill of ['pm-orchestrator', 'market-researcher', 'product-designer', 'principal-engineer', 'qa-auditor', 'code-level-ux-auditor', 'release-management']) {
      assert.ok(fs.existsSync(path.join(tmp, '.agents/skills', skill, 'SKILL.md')), `missing skill ${skill}`);
    }
    assert.ok(fs.existsSync(path.join(tmp, '.agents/agents/qa-auditor.md')), '--roles with antigravity must install .agents/agents/qa-auditor.md');
    assert.ok(fs.existsSync(path.join(tmp, '.agents/workflows/discover.md')));
    assert.ok(fs.existsSync(path.join(tmp, '.claude/commands/discover.md')));
  });

  test('--ci generates .github/workflows/gripm-audit.yml with v3 action + SARIF and respects non-destructive protection', (t) => {
    const tmp = makeTempRepo('pb-opt-ci-');
    t.after(() => fs.rmSync(tmp, { recursive: true, force: true }));

    const res1 = spawnSync(process.execPath, [INIT_CLI, '--repo', tmp, '--source', REPO_ROOT, '--ci', '--yes'], { encoding: 'utf8' });
    assert.equal(res1.status, 0, res1.stderr || res1.stdout);

    const wfPath = path.join(tmp, '.github/workflows/gripm-audit.yml');
    assert.ok(fs.existsSync(wfPath));
    assert.ok(fs.existsSync(path.join(tmp, 'templates/ci-pr-template.yml')), '--ci must install templates/ci-pr-template.yml');
    assert.ok(fs.existsSync(path.join(tmp, 'templates/ci-release-template.yml')), '--ci must install templates/ci-release-template.yml');
    const wf = fs.readFileSync(wfPath, 'utf8');
    assert.match(wf, /uses:\s*pablojavierrodriguez\/gripm-playbook@v3/);
    assert.match(wf, /upload-sarif:\s*'true'/);
    assert.match(wf, /security-events:\s*write/);

    // Non-destructive when customized without --force
    const custom = '# custom local workflow\n';
    fs.writeFileSync(wfPath, custom, 'utf8');
    const res2 = spawnSync(process.execPath, [INIT_CLI, '--repo', tmp, '--source', REPO_ROOT, '--ci', '--yes'], { encoding: 'utf8' });
    assert.equal(res2.status, 0, res2.stderr || res2.stdout);
    assert.equal(fs.readFileSync(wfPath, 'utf8'), custom);
    assert.match(res2.stdout, /protected/);

    // Overwritten when --force is passed
    const res3 = spawnSync(process.execPath, [INIT_CLI, '--repo', tmp, '--source', REPO_ROOT, '--ci', '--force', '--yes'], { encoding: 'utf8' });
    assert.equal(res3.status, 0, res3.stderr || res3.stdout);
    assert.match(fs.readFileSync(wfPath, 'utf8'), /pablojavierrodriguez\/gripm-playbook@v3/);
  });

  test('--help exposes simplified opt-in flags and legacy flags remain backwards-compatible', (t) => {
    const helpRes = spawnSync(process.execPath, [INIT_CLI, '--help'], { encoding: 'utf8' });
    assert.equal(helpRes.status, 0);
    assert.match(helpRes.stdout, /--board/);
    assert.match(helpRes.stdout, /--sprints/);
    assert.match(helpRes.stdout, /--roles/);
    assert.match(helpRes.stdout, /--ci/);
    assert.ok(!/--preset/.test(helpRes.stdout), 'primary --help must omit legacy --preset');
    assert.ok(!/--mode/.test(helpRes.stdout), 'primary --help must omit legacy --mode');
    assert.ok(!/[—–]/.test(helpRes.stdout), '--help must contain zero em-dash or en-dash');

    const tmp = makeTempRepo('pb-legacy-flags-');
    t.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
    const legacyRes = spawnSync(process.execPath, [
      INIT_CLI, '--repo', tmp, '--source', REPO_ROOT,
      '--tier', 'standard', '--methodology', 'kanban', '--skills', 'all', '--yes',
    ], { encoding: 'utf8' });
    assert.equal(legacyRes.status, 0, legacyRes.stderr || legacyRes.stdout);
    assert.ok(fs.existsSync(path.join(tmp, '.agents/skills/qa-auditor/SKILL.md')));
    assert.ok(!fs.existsSync(path.join(tmp, 'docs/sprints/SPRINT_SPEC_TEMPLATE.md')));
  });

  test('B1: uses local playbook bin when @gripm/playbook is a devDependency and npx -y otherwise', (t) => {
    const tmpLocal = makeTempRepo('pb-b1-local-', {
      name: 'local-dep-app',
      devDependencies: { '@gripm/playbook': '^3.3.0' },
    });
    t.after(() => fs.rmSync(tmpLocal, { recursive: true, force: true }));

    const res = spawnSync(process.execPath, [INIT_CLI, '--repo', tmpLocal, '--source', REPO_ROOT, '--yes'], { encoding: 'utf8' });
    assert.equal(res.status, 0, res.stderr || res.stdout);
    const pkg = JSON.parse(fs.readFileSync(path.join(tmpLocal, 'package.json'), 'utf8'));
    assert.equal(pkg.scripts.verify, 'playbook verify');
    assert.equal(pkg.scripts['check:loc'], 'playbook check-loc');
  });

  test('B3: --board prints validation script tip when package.json lacks validate/typecheck/lint/check and gate-qa falls back to lint/check', async (t) => {
    const { resolvePyramid } = await import('../scripts/gate-qa.mjs');
    const tmp = makeTempRepo('pb-b3-board-', { name: 'board-lint-app', scripts: { lint: 'echo ok', test: 'echo ok' } });
    t.after(() => fs.rmSync(tmp, { recursive: true, force: true }));

    const steps = resolvePyramid(tmp);
    const validateStep = steps.find((s) => s.id === 'validate');
    assert.equal(validateStep.available, true, 'validate step must fall back to "lint" script');
    assert.equal(validateStep.script, 'lint');

    const tmpEmpty = makeTempRepo('pb-b3-tip-', { name: 'board-no-scripts' });
    t.after(() => fs.rmSync(tmpEmpty, { recursive: true, force: true }));
    const initRes = spawnSync(process.execPath, [INIT_CLI, '--repo', tmpEmpty, '--source', REPO_ROOT, '--board', '--yes'], { encoding: 'utf8' });
    assert.equal(initRes.status, 0, initRes.stderr || initRes.stdout);
    assert.match(initRes.stdout, /Add a .*typecheck/i, 'must guide user to add typecheck/validate/lint script');
  });

  test('lite AGENTS.md on backend repo omits uninstalled skills, legacy --tier standard, and UI/mobile rules; --harness claude-code works', (t) => {
    const tmp = makeTempRepo('pb-backend-lite-', {
      name: 'backend-api',
      dependencies: { fastify: '^5.0.0' },
    });
    t.after(() => fs.rmSync(tmp, { recursive: true, force: true }));

    const res = spawnSync(process.execPath, [
      INIT_CLI, '--repo', tmp, '--source', REPO_ROOT, '--harness', 'claude-code', '--yes',
    ], { encoding: 'utf8' });
    assert.equal(res.status, 0, res.stderr || res.stdout);

    assert.ok(fs.existsSync(path.join(tmp, 'CLAUDE.md')), '--harness claude-code alias must generate CLAUDE.md');
    const agents = fs.readFileSync(path.join(tmp, 'AGENTS.md'), 'utf8');
    assert.ok(!agents.includes('.agents/skills/'), 'lite AGENTS.md without --roles must not reference .agents/skills/');
    assert.ok(!agents.includes('--tier standard'), 'lite AGENTS.md must not suggest legacy --tier standard');
    assert.ok(!agents.includes('44x44px') && !agents.includes('44×44px'), 'backend-only AGENTS.md must not include mobile 44x44px rule');
    assert.ok(!agents.includes('Controlled Inputs'), 'backend-only AGENTS.md must not include form Controlled Inputs rule');
  });

  test('PLAY-127: init warns when package.json lacks real test/typecheck/build scripts and omits warning when present', (t) => {
    const tmpNoScripts = makeTempRepo('pb-init-warn-empty-', {
      name: 'empty-repo',
      scripts: { test: 'echo "Error: no test specified" && exit 1' },
    });
    t.after(() => fs.rmSync(tmpNoScripts, { recursive: true, force: true }));

    const warnRes = spawnSync(process.execPath, [INIT_CLI, '--repo', tmpNoScripts, '--source', REPO_ROOT, '--yes'], { encoding: 'utf8' });
    assert.equal(warnRes.status, 0, warnRes.stderr || warnRes.stdout);
    assert.match(warnRes.stdout, /UNVERIFIED/, 'init must warn when no real test/typecheck/build script exists');
    assert.match(warnRes.stdout, /--fast/, 'init warning must suggest --fast');

    const tmpWithTest = makeTempRepo('pb-init-warn-ok-', {
      name: 'tested-repo',
      scripts: { test: 'node --test' },
    });
    t.after(() => fs.rmSync(tmpWithTest, { recursive: true, force: true }));

    const okRes = spawnSync(process.execPath, [INIT_CLI, '--repo', tmpWithTest, '--source', REPO_ROOT, '--yes'], { encoding: 'utf8' });
    assert.equal(okRes.status, 0, okRes.stderr || okRes.stdout);
    assert.doesNotMatch(okRes.stdout, /will block as UNVERIFIED/, 'init must not emit missing-scripts warning when test script exists');
  });
});
