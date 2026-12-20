import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { checkVersionParity } from '../scripts/validate-repo.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const VALIDATOR = path.join(ROOT, 'scripts', 'validate-repo.mjs');
const MANIFEST = path.join(ROOT, '.playbook-manifest.json');
const SYNC = path.join(ROOT, 'scripts', 'sync-playbook.mjs');

const repoSource = (file) => fs.readFileSync(file, 'utf8');
const repoManifest = () => JSON.parse(fs.readFileSync(MANIFEST, 'utf8'));

// The canonical vocabulary lives in the validator; reading it from the source
// keeps this test from drifting into a second copy of the list.
const CANONICAL_STATUSES = [
  ...repoSource(path.join(ROOT, 'scripts', 'validate-repo.mjs'))
    .match(/const CANONICAL_STATUSES = \[([^\]]+)\]/)[1]
    .matchAll(/'([^']+)'/g),
].map((m) => m[1]);

/**
 * Builds a throwaway copy of the repo with one file mutated, so the validator can
 * be run against a broken state. Copying is required because the validator
 * resolves every path relative to its own location.
 */
function sandbox(mutate) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'validate-'));
  for (const rel of ['scripts', 'docs', '.agents', '.claude', '.claude-plugin', 'agents', 'hooks', 'assets', 'skills', 'backlog', 'tests']) {
    const from = path.join(ROOT, rel);
    if (fs.existsSync(from)) {
      fs.cpSync(from, path.join(dir, rel), { recursive: true });
    }
  }
  for (const rel of ['package.json', '.playbook-manifest.json', 'plugin.json', 'hooks.json', 'AGENTS.md', 'CONTRIBUTING.md', 'CHANGELOG.md', 'README.md', 'llms.txt', '.locignore', '.gitignore']) {
    const from = path.join(ROOT, rel);
    if (fs.existsSync(from)) fs.copyFileSync(from, path.join(dir, rel));
  }
  mutate(dir);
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

describe('manifest ⇄ documentation (PLAY-020 AC #2)', () => {
  test('the real repo passes', () => {
    const { code } = runValidator(ROOT);
    assert.equal(code, 0, 'the shipped repo must satisfy its own check');
  });

  test('the gate is installed by the manifest', () => {
    assert.ok(repoManifest().core.includes('scripts/gate-qa.mjs'));
  });

  test('the domain template is installed by the manifest', () => {
    assert.ok(repoManifest().core.includes('docs/DOMAIN_TEMPLATE.md'));
  });

  test('fails when a core skill documents a script the manifest does not install', () => {
    const dir = sandbox((root) => {
      const manifest = JSON.parse(fs.readFileSync(path.join(root, '.playbook-manifest.json'), 'utf8'));
      manifest.core = manifest.core.filter((f) => f !== 'scripts/gate-qa.mjs');
      fs.writeFileSync(path.join(root, '.playbook-manifest.json'), JSON.stringify(manifest, null, 2));
    });

    const { code, stdout } = runValidator(dir);
    assert.notEqual(code, 0, 'a documented-but-uninstalled command must fail the build');
    assert.match(stdout, /manifest does not install it/);
  });

  test('reports each (document, target) pair once', () => {
    const dir = sandbox((root) => {
      const manifest = JSON.parse(fs.readFileSync(path.join(root, '.playbook-manifest.json'), 'utf8'));
      manifest.core = manifest.core.filter((f) => f !== 'scripts/gate-qa.mjs');
      fs.writeFileSync(path.join(root, '.playbook-manifest.json'), JSON.stringify(manifest, null, 2));
      // Name the same command three times in ONE document. Three documents
      // mentioning it is three defects; three mentions in one document is one.
      const skill = path.join(root, '.agents', 'skills', 'qa-auditor', 'SKILL.md');
      fs.writeFileSync(skill, `${fs.readFileSync(skill, 'utf8')}\n\nnode scripts/gate-qa.mjs again\nnode scripts/gate-qa.mjs once more\n`);
    });

    const { stdout } = runValidator(dir);
    const forThisDoc = stdout
      .split('\n')
      .filter((l) => l.includes('qa-auditor') && l.includes('does not install'));
    assert.equal(forThisDoc.length, 1, 'a command named three times in one document is one defect');
  });

  test('fails when a stack skill documents a script the manifest does not install (PLAY-042)', () => {
    const dir = sandbox((root) => {
      const skill = path.join(root, '.agents', 'stacks', 'pwa', 'skills', 'pwa-assets-audit', 'SKILL.md');
      fs.writeFileSync(skill, `${fs.readFileSync(skill, 'utf8')}\n\nnode scripts/ghost-script.mjs\n`);
    });

    const { code, stdout } = runValidator(dir);
    assert.notEqual(code, 0, 'a stack skill referencing an uninstalled script must fail the build');
    assert.match(stdout, /ghost-script\.mjs/);
    assert.match(stdout, /manifest does not install it/);
  });
});

describe('manifest ⇄ FALLBACK_CORE_FILES (PLAY-020 AC #1)', () => {
  test('fails when a manifest entry is missing from the fallback', () => {
    const dir = sandbox((root) => {
      const sync = path.join(root, 'scripts', 'sync-playbook.mjs');
      fs.writeFileSync(sync, repoSource(SYNC).replace("  'scripts/gate-qa.mjs',\n", ''));
    });

    const { code, stdout } = runValidator(dir);
    assert.notEqual(code, 0);
    assert.match(stdout, /missing from FALLBACK_CORE_FILES/);
  });

  test('fails when the fallback carries an entry the manifest does not', () => {
    const dir = sandbox((root) => {
      const sync = path.join(root, 'scripts', 'sync-playbook.mjs');
      fs.writeFileSync(sync, repoSource(SYNC).replace('];', "  'scripts/ghost.mjs',\n];"));
      fs.writeFileSync(path.join(root, 'scripts', 'ghost.mjs'), '// placeholder\n');
    });

    const { code, stdout } = runValidator(dir);
    assert.notEqual(code, 0);
    assert.match(stdout, /in FALLBACK_CORE_FILES but not in the manifest/);
  });

  test('the two lists are in parity in the shipped repo', () => {
    const block = repoSource(SYNC).match(/FALLBACK_CORE_FILES\s*=\s*\[([\s\S]*?)\]/);
    assert.ok(block, 'FALLBACK_CORE_FILES must remain discoverable by the check');
    const fallback = [...block[1].matchAll(/'([^']+)'/g)].map((m) => m[1]);
    assert.deepEqual([...fallback].sort(), [...repoManifest().core].sort());
  });
});

describe('pyramid parity (PLAY-015 AC #1)', () => {
  test('the real repo passes', () => {
    assert.equal(runValidator(ROOT).code, 0);
  });

  test('fails when the gate stops executing a step the skill declares blocking', () => {
    const dir = sandbox((root) => {
      const p = path.join(root, 'scripts', 'gate-qa.mjs');
      fs.writeFileSync(p, fs.readFileSync(p, 'utf8').replace(/^\s*\{ id: 'spec'.*\r?\n/m, ''), 'utf8');
    });

    const { code, stdout } = runValidator(dir);
    assert.notEqual(code, 0, 'a documented blocking step the gate cannot run is a silent hole');
    assert.match(stdout, /declares "Spec - backlog consistency" as blocking/);
  });

  test('control: the shipped repo really does execute every blocking step', () => {
    const gate = repoSource(path.join(ROOT, 'scripts', 'gate-qa.mjs'));
    const table = gate.match(/const PYRAMID_STEPS\s*=\s*\[([\s\S]*?)\n\];/);
    assert.ok(table, 'PYRAMID_STEPS must stay discoverable by the check');
    const ids = [...table[1].matchAll(/id:\s*'([^']+)'/g)].map((m) => m[1]);
    for (const id of ['validate', 'test', 'spec', 'audit:ux', 'build']) {
      assert.ok(ids.includes(id), `the gate must execute ${id}`);
    }
  });
});

describe('status vocabulary is compared, not substring-matched', () => {
  test('fails when a canonical status row is deleted from the state table', () => {
    // The substring version of this check passed with the whole `blocked` row
    // removed, because the token still appeared eight times elsewhere.
    const dir = sandbox((root) => {
      const p = path.join(root, '.agents', 'STATE_MACHINE.md');
      const content = fs.readFileSync(p, 'utf8').replace(/^\|\s*\*\*Delivery\*\*\s*\|\s*`blocked`.*\r?\n/m, '');
      fs.writeFileSync(p, content, 'utf8');
    });

    const { code, stdout } = runValidator(dir);
    assert.notEqual(code, 0, 'a deleted status row must fail even if the token survives in prose');
    assert.match(stdout, /does not define "blocked" as a row/);
  });

  test('fails when BACKLOG.md publishes a status the state machine does not define', () => {
    const dir = sandbox((root) => {
      const p = path.join(root, 'docs', 'BACKLOG.md');
      fs.writeFileSync(
        p,
        fs.readFileSync(p, 'utf8').replace('`ideas` | `draft`', '`ideas` | `archived` | `draft`'),
        'utf8',
      );
    });

    const { code, stdout } = runValidator(dir);
    assert.notEqual(code, 0);
    assert.match(stdout, /publishes "archived" as a valid status/);
  });

  test('the canonical vocabulary covers every documented status', () => {
    assert.deepEqual(
      [...CANONICAL_STATUSES],
      ['ideas', 'draft', 'blocked', 'doing', 'review', 'ready', 'done', 'dismissed'],
    );
  });
});

describe('gate-review-items (CI entry point)', () => {
  const REVIEWER = path.join(ROOT, 'scripts', 'gate-review-items.mjs');

  test('exits 0 when every item in review satisfies the gate', () => {
    const dir = sandbox((root) => {
      const tasks = path.join(root, 'backlog', 'tasks');
      const name = fs.readdirSync(tasks).find((f) => f.startsWith('PLAY-014'));
      if (name) {
        const file = path.join(tasks, name);
        fs.writeFileSync(
          file,
          fs
            .readFileSync(file, 'utf8')
            .replace(/^status:\s*.+$/m, 'status: review')
            .replace(/^releasedAt:\s*.+\r?\n/im, ''),
        );
      }
    });
    const stdout = execFileSync(process.execPath, [path.join(dir, 'scripts', 'gate-review-items.mjs')], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    assert.match(stdout, /satisfy the task-level gate/);
  });

  test('treats exit 2 from --no-run as success, not failure', () => {
    // This is the bug the first CI version had: it ran `--no-run`, whose exit
    // code is 2 by design, and read that as a failure.
    const stdout = execFileSync(process.execPath, [REVIEWER], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
    assert.doesNotMatch(stdout, /FAIL/, 'every reviewed item is currently gate-clean');
  });

  test('fails when an item in review has an unchecked criterion', () => {
    const dir = sandbox((root) => {
      const tasks = path.join(root, 'backlog', 'tasks');
      const name = fs.readdirSync(tasks).find((f) => f.startsWith('PLAY-015'));
      const file = path.join(tasks, name);
      fs.writeFileSync(
        file,
        fs.readFileSync(file, 'utf8')
          .replace(/^status:\s*.+$/m, 'status: review')
          .replace('- [x] #1 ', '- [ ] #1 '),
      );
    });

    let failed = false;
    let output = '';
    try {
      execFileSync(process.execPath, [path.join(dir, 'scripts', 'gate-review-items.mjs')], {
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'pipe'],
      });
    } catch (err) {
      failed = err.status !== 0;
      output = `${err.stdout || ''}${err.stderr || ''}`;
    }
    assert.ok(failed, 'an unchecked acceptance criterion must break the CI gate');
    assert.match(output, /acceptance criteria are still unchecked/, 'CI output must include the specific failure reason from gate-qa.mjs');
  });
});

describe('Anti-Dev-Production-Deploy and Release Protocol (PLAY-048)', () => {
  test('STATE_MACHINE.md declares Anti-Dev-Production-Deploy invariant', () => {
    const sm = fs.readFileSync(path.join(ROOT, '.agents', 'STATE_MACHINE.md'), 'utf8');
    assert.match(sm, /Anti-Dev-Production-Deploy/);
    assert.match(sm, /Prohibited to trigger production deployments.*from the `dev` branch/);
  });

  test('git-workflow.md defines Release Deployment Protocol with main fast-forward merge', () => {
    const gw = fs.readFileSync(path.join(ROOT, '.agents', 'rules', 'git-workflow.md'), 'utf8');
    assert.match(gw, /## Release Deployment Protocol & Anti-Dev-Production Invariant/);
    assert.match(gw, /git merge dev --ff-only/);
    assert.match(gw, /git checkout main/);
    assert.match(gw, /git checkout dev/);
  });

  test('pm-orchestrator/SKILL.md documents Release Delivery guardrail', () => {
    const pm = fs.readFileSync(path.join(ROOT, '.agents', 'skills', 'pm-orchestrator', 'SKILL.md'), 'utf8');
    assert.match(pm, /Release Delivery & Anti-Dev-Production Guardrail/);
    assert.match(pm, /Never execute production deploy commands from `dev`/);
  });
});

describe('Release Pipeline Consolidation and Anti-Premature-Tagging (PLAY-049)', () => {
  test('redundant publish.yml workflow is removed in favor of unified ci.yml', () => {
    assert.ok(!fs.existsSync(path.join(ROOT, '.github', 'workflows', 'publish.yml')), 'publish.yml must be removed to prevent duplicate workflows');
    assert.ok(fs.existsSync(path.join(ROOT, '.github', 'workflows', 'ci.yml')), 'ci.yml must exist as the canonical release workflow');
  });

  test('git-workflow.md mandates Anti-Premature-Tagging Rule for automated CI releases', () => {
    const gw = fs.readFileSync(path.join(ROOT, '.agents', 'rules', 'git-workflow.md'), 'utf8');
    assert.match(gw, /Anti-Premature-Tagging Rule/);
    assert.match(gw, /For Automated CI\/CD Pipelines/);
  });
});

describe('Mobile Information Architecture & BottomNav Reachability (PLAY-072)', () => {
  test('pm-orchestrator, product-designer, qa-auditor and mobile-ux-design enforce Critical Action Reachability from BottomNav', () => {
    const pm = fs.readFileSync(path.join(ROOT, '.agents', 'skills', 'pm-orchestrator', 'SKILL.md'), 'utf8');
    const pd = fs.readFileSync(path.join(ROOT, '.agents', 'skills', 'product-designer', 'SKILL.md'), 'utf8');
    const qa = fs.readFileSync(path.join(ROOT, '.agents', 'skills', 'qa-auditor', 'SKILL.md'), 'utf8');
    const mob = fs.readFileSync(path.join(ROOT, '.agents', 'stacks', 'mobile', 'skills', 'mobile-ux-design', 'SKILL.md'), 'utf8');

    assert.match(pm, /BottomNav/);
    assert.match(pm, /Critical Action Reachability Matrix/);
    assert.match(pd, /Critical Action Reachability Matrix/);
    assert.match(pd, /BottomNav/);
    assert.match(qa, /BottomNav Critical Action Reachability/);
    assert.match(mob, /Arquitectura de Informacion Movil y Alcanzabilidad \(BottomNav\)/);
  });
});

describe('Harness-Agnostic Context Isolation Contract (PLAY-079)', () => {
  test('TEAM_PLAYBOOK.md documents Context Isolation Contract and all 7 harness mappings', () => {
    const tp = fs.readFileSync(path.join(ROOT, '.agents', 'TEAM_PLAYBOOK.md'), 'utf8');
    assert.match(tp, /### Context Isolation Contract/);
    assert.match(tp, /### 🔌 Per-Harness Mapping Table/);
    for (const label of [
      'Claude Code',
      'Antigravity',
      'Cursor',
      'OpenCode',
      'VS Code Copilot',
      'Windsurf',
      'Fallback Clean-Session Protocol',
    ]) {
      assert.ok(tp.includes(label), `TEAM_PLAYBOOK.md mapping table missing "${label}"`);
    }
    assert.ok(!tp.includes('Harness Invocation (`invoke_subagent`)'), 'TEAM_PLAYBOOK.md Handoff Matrix must stay harness-agnostic');
    const tpWithoutMapping = tp.replace(/### 🔌 Per-Harness Mapping Table[\s\S]*?### 🟢 When to Parallelize/, '');
    assert.ok(!tpWithoutMapping.includes('TypeName:'), 'TEAM_PLAYBOOK.md outside the Antigravity mapping row must not hardcode TypeName syntax');
    assert.ok(!/[—–]/.test(tp.replace(/`[^`]*`/g, '')), 'TEAM_PLAYBOOK.md prose must not contain em-dash or en-dash');
  });

  test('core skills and STATE_MACHINE.md avoid Antigravity-only invoke_subagent requirement', () => {
    const checked = [
      '.agents/STATE_MACHINE.md',
      '.agents/skills/pm-orchestrator/SKILL.md',
      '.agents/skills/qa-auditor/SKILL.md',
      '.agents/skills/principal-engineer/SKILL.md',
    ];
    for (const rel of checked) {
      const content = fs.readFileSync(path.join(ROOT, rel), 'utf8');
      assert.ok(!content.includes('TypeName:'), `${rel} must not hardcode Antigravity TypeName syntax`);
      assert.ok(!/[—–]/.test(content.replace(/`[^`]*`/g, '')), `${rel} prose must not contain em-dash or en-dash`);
    }
    const pm = fs.readFileSync(path.join(ROOT, '.agents', 'skills', 'pm-orchestrator', 'SKILL.md'), 'utf8');
    assert.match(pm, /Context Isolation Contract/);
    assert.match(pm, /\.claude\/agents\/\*\.md/);
  });
});

describe('llms.txt, skill description metadata <= 300 chars, and package payload (PLAY-083)', () => {
  test('fails when root llms.txt is missing', () => {
    const dir = sandbox((root) => {
      fs.rmSync(path.join(root, 'llms.txt'), { force: true });
    });
    const { code, stdout } = runValidator(dir);
    assert.notEqual(code, 0);
    assert.match(stdout, /\[llms\].*Root llms\.txt is missing/);
    fs.rmSync(dir, { recursive: true, force: true });
  });

  test('fails when llms.txt contains a broken local link or em/en-dash', () => {
    const dir = sandbox((root) => {
      const llmsPath = path.join(root, 'llms.txt');
      fs.writeFileSync(
        llmsPath,
        `${fs.readFileSync(llmsPath, 'utf8')}\n- [Broken](./skills/does-not-exist/SKILL.md) — broken\n`,
        'utf8',
      );
    });
    const { code, stdout } = runValidator(dir);
    assert.notEqual(code, 0);
    assert.match(stdout, /\[llms\].*llms\.txt links to a missing path: \.\/skills\/does-not-exist\/SKILL\.md/);
    assert.match(stdout, /\[llms\].*unicode em-dash or en-dash/);
    fs.rmSync(dir, { recursive: true, force: true });
  });

  test('fails when any SKILL.md frontmatter description exceeds 300 characters', () => {
    const dir = sandbox((root) => {
      const skillPath = path.join(root, '.agents', 'skills', 'principal-engineer', 'SKILL.md');
      const longDesc = 'A'.repeat(301);
      const updated = fs.readFileSync(skillPath, 'utf8').replace(/^description:.*$/m, `description: ${longDesc}`);
      fs.writeFileSync(skillPath, updated, 'utf8');
      fs.writeFileSync(path.join(root, 'skills', 'principal-engineer', 'SKILL.md'), updated, 'utf8');
    });
    const { code, stdout } = runValidator(dir);
    assert.notEqual(code, 0);
    assert.match(stdout, /\[frontmatter\].*exceeds 300 characters \(301\)/);
    fs.rmSync(dir, { recursive: true, force: true });
  });

  test('all 17 SKILL.md descriptions stay <= 300 chars without em/en-dashes and README links cleanly', () => {
    const skillDirs = fs
      .readdirSync(path.join(ROOT, 'skills'), { withFileTypes: true })
      .filter((e) => e.isDirectory())
      .map((e) => e.name);
    assert.equal(skillDirs.length, 17);

    for (const name of skillDirs) {
      const content = fs.readFileSync(path.join(ROOT, 'skills', name, 'SKILL.md'), 'utf8').replace(/\r\n/g, '\n');
      const fm = content.slice(4, content.indexOf('\n---', 4));
      const desc = fm.match(/^description:\s*(.+)$/m)[1].trim();
      assert.ok(desc.length > 0 && desc.length <= 300, `skills/${name}/SKILL.md description length ${desc.length} > 300`);
      assert.ok(!/[—–]/.test(desc), `skills/${name}/SKILL.md description must not contain em/en-dash`);
    }

    const llms = fs.readFileSync(path.join(ROOT, 'llms.txt'), 'utf8');
    const readme = fs.readFileSync(path.join(ROOT, 'README.md'), 'utf8');
    assert.ok(!/[—–]/.test(llms), 'llms.txt must not contain em/en-dash');
    assert.ok(!/[—–]/.test(readme), 'README.md must not contain em/en-dash');
    assert.match(readme, /npx skills add pablojavierrodriguez\/gripm-playbook/);
    assert.match(readme, /agy plugin install pablojavierrodriguez\/gripm-playbook/);
    assert.match(readme, /\/plugin marketplace add pablojavierrodriguez\/gripm-playbook/);
    assert.match(readme, /npx @gripm\/playbook init/);
    assert.match(readme, /llms\.txt/);
    assert.match(llms, /agy plugin install pablojavierrodriguez\/gripm-playbook/);
  });

  test('package.json files and npm pack --dry-run include llms.txt', () => {
    const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
    assert.ok(Array.isArray(pkg.files) && pkg.files.includes('llms.txt'), 'package.json files must include llms.txt');
    for (const required of ['plugin.json', 'agents', 'assets', 'hooks', 'hooks.json']) {
      assert.ok(pkg.files.includes(required), `package.json files must include ${required}`);
    }
    assert.ok(!pkg.files.includes('rules'), 'package.json files must not include rules');

    const tmpCache = fs.mkdtempSync(path.join(os.tmpdir(), 'playbook-npm-cache-'));
    try {
      const env = { ...process.env, npm_config_cache: tmpCache };
      const res = process.platform === 'win32'
        ? spawnSync('npm.cmd pack --dry-run --json', {
            cwd: ROOT,
            encoding: 'utf8',
            env,
            shell: true,
            stdio: ['ignore', 'pipe', 'pipe'],
          })
        : spawnSync('npm', ['pack', '--dry-run', '--json'], {
            cwd: ROOT,
            encoding: 'utf8',
            env,
            stdio: ['ignore', 'pipe', 'pipe'],
          });
      assert.equal(res.status, 0, `npm pack --dry-run failed: ${res.stderr || res.stdout}`);
      assert.match(res.stdout, /"path":\s*"llms\.txt"/);
      assert.doesNotMatch(res.stdout, /"path":\s*"rules\//);
    } finally {
      fs.rmSync(tmpCache, { recursive: true, force: true });
    }
  });
});

describe('version parity across package.json, .playbook-manifest.json, and plugin.json (PLAY-087)', () => {
  test('fails when .playbook-manifest.json version drifts from package.json', () => {
    const dir = sandbox((root) => {
      const manifestPath = path.join(root, '.playbook-manifest.json');
      const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
      manifest.version = '0.0.1-drift';
      fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2), 'utf8');
    });

    try {
      const { code, stdout } = runValidator(dir);
      assert.equal(code, 1);
      assert.match(stdout, /\[manifest\].*\.playbook-manifest\.json version \(0\.0\.1-drift\) does not match package\.json version/);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  test('fails when .claude-plugin/plugin.json version drifts from package.json', () => {
    const dir = sandbox((root) => {
      const pluginPath = path.join(root, '.claude-plugin', 'plugin.json');
      const plugin = JSON.parse(fs.readFileSync(pluginPath, 'utf8'));
      plugin.version = '0.0.1-drift';
      fs.writeFileSync(pluginPath, JSON.stringify(plugin, null, 2), 'utf8');
    });

    try {
      const { code, stdout } = runValidator(dir);
      assert.equal(code, 1);
      assert.match(stdout, /\[manifest\].*\.claude-plugin\/plugin\.json version \(0\.0\.1-drift\) does not match package\.json version/);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  test('fails when .playbook-manifest.json is missing version', () => {
    const dir = sandbox((root) => {
      const manifestPath = path.join(root, '.playbook-manifest.json');
      const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
      delete manifest.version;
      fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2), 'utf8');
    });

    try {
      const { code, stdout } = runValidator(dir);
      assert.equal(code, 1);
      assert.match(stdout, /\[manifest\].*\.playbook-manifest\.json is missing a valid "version"/);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  test('fails when plugin.json version drifts from package.json', () => {
    const dir = sandbox((root) => {
      const pluginPath = path.join(root, 'plugin.json');
      const plugin = JSON.parse(fs.readFileSync(pluginPath, 'utf8'));
      plugin.version = '0.0.1-drift';
      fs.writeFileSync(pluginPath, JSON.stringify(plugin, null, 2), 'utf8');
    });

    try {
      const { code, stdout } = runValidator(dir);
      assert.equal(code, 1);
      assert.match(stdout, /\[manifest\].*plugin\.json version \(0\.0\.1-drift\) does not match package\.json version/);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  test('checkVersionParity helper passes when package.json, manifest, and plugin manifests match', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ver-parity-'));
    try {
      fs.writeFileSync(path.join(dir, 'package.json'), JSON.stringify({ version: '2.11.0' }), 'utf8');
      fs.writeFileSync(path.join(dir, '.playbook-manifest.json'), JSON.stringify({ version: '2.11.0' }), 'utf8');
      fs.mkdirSync(path.join(dir, '.claude-plugin'), { recursive: true });
      fs.writeFileSync(path.join(dir, '.claude-plugin', 'plugin.json'), JSON.stringify({ version: '2.11.0' }), 'utf8');
      fs.writeFileSync(
        path.join(dir, '.claude-plugin', 'marketplace.json'),
        JSON.stringify({ plugins: [{ name: 'gripm-playbook', version: '2.11.0' }] }),
        'utf8',
      );
      fs.writeFileSync(path.join(dir, 'plugin.json'), JSON.stringify({ version: '2.11.0' }), 'utf8');

      const reported = [];
      const found = checkVersionParity(dir, (check, msg) => reported.push(`[${check}] ${msg}`));
      assert.deepEqual(found, []);
      assert.deepEqual(reported, []);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe('Testing scalability, Coverage Ratchet, and Inspect Setup First (PLAY-094)', () => {
  test('qa-auditor/SKILL.md distinguishes Inner-Loop vs. Single Outer-Loop Gate, Coverage Ratchet, and configurable timeout', () => {
    const qa = fs.readFileSync(path.join(ROOT, '.agents', 'skills', 'qa-auditor', 'SKILL.md'), 'utf8');
    assert.match(qa, /\|\s*2\s*\|\s*Headless tests \(Unit & Component Integration\)\s*\|/);
    assert.match(qa, /Inner-Loop Targeted Run/);
    assert.match(qa, /Single Outer-Loop Gate/);
    assert.match(qa, /npx vitest run/);
    assert.match(qa, /Coverage Ratchet/);
    for (const metric of ['`lines`', '`branches`', '`functions`', '`statements`']) {
      assert.ok(qa.includes(metric), `qa-auditor/SKILL.md Coverage Ratchet missing ${metric}`);
    }
    assert.match(qa, /without explicit PO approval/);
    assert.match(qa, /--timeout/);
    assert.match(qa, /PLAYBOOK_TIMEOUT/);
    assert.ok(!/[—–]/.test(qa.replace(/`[^`]*`/g, '')), 'qa-auditor/SKILL.md prose must not contain em-dash or en-dash');
  });

  test('principal-engineer/SKILL.md documents Inspect Setup First in Section 9.2 and Inner-Loop vs. Single Outer-Loop Gate in Section 13', () => {
    const pe = fs.readFileSync(path.join(ROOT, '.agents', 'skills', 'principal-engineer', 'SKILL.md'), 'utf8');
    const sec9 = pe.match(/### 9\. Honest Scope & Residual Risk Declaration([\s\S]*?)### 10\./)?.[1] ?? '';
    const sec13 = pe.match(/### 13\. Headless Component Integration & Anti-Hanging Test Discipline([\s\S]*?)### 14\./)?.[1] ?? '';
    assert.match(sec9, /Inspect Setup First/);
    assert.match(sec9, /setupFiles/);
    assert.match(sec9, /test-utils/);
    assert.match(sec13, /Inner-Loop Targeted Run/);
    assert.match(sec13, /Single Outer-Loop Gate/);
    assert.ok(!/[—–]/.test(pe.replace(/`[^`]*`/g, '')), 'principal-engineer/SKILL.md prose must not contain em-dash or en-dash');
  });

  test('testing-patterns/SKILL.md codifies Inner-Loop vs. Outer-Loop, Coverage Ratchet, and Inspect Setup First', () => {
    const tp = fs.readFileSync(path.join(ROOT, '.agents', 'stacks', 'testing', 'skills', 'testing-patterns', 'SKILL.md'), 'utf8');
    assert.match(tp, /Inner-Loop Targeted Runs vs\. Single Outer-Loop Gate/);
    assert.match(tp, /Coverage Ratchet/);
    assert.match(tp, /Inspect Setup First/);
    assert.match(tp, /setupFiles/);
    assert.match(tp, /test-utils/);
    assert.ok(!/[—–]/.test(tp.replace(/`[^`]*`/g, '')), 'testing-patterns/SKILL.md prose must not contain em-dash or en-dash');
  });
});

describe('Portable skills/ link validation and zero-install CLI guard (PLAY-103)', () => {
  test('fails when a broken relative Markdown link is introduced inside skills/', () => {
    const dir = sandbox((root) => {
      const p = path.join(root, 'skills', 'pm-orchestrator', 'SKILL.md');
      fs.writeFileSync(
        p,
        `${fs.readFileSync(p, 'utf8')}\nSee [broken](../../NON_EXISTENT_FILE.md).\n`,
        'utf8',
      );
    });

    const { code, stdout } = runValidator(dir);
    assert.notEqual(code, 0, 'broken relative link inside skills/ must fail validate-repo');
    assert.match(stdout, /\[links\].*skills[\\/]+pm-orchestrator[\\/]+SKILL\.md links to a missing path: \.\.\/\.\.\/NON_EXISTENT_FILE\.md/);
  });

  test('fails when bare "npx playbook " appears in agents/ or skills/', () => {
    const dirAgent = sandbox((root) => {
      const p = path.join(root, 'agents', 'qa-auditor.md');
      fs.writeFileSync(
        p,
        fs.readFileSync(p, 'utf8').replace('npx -y @gripm/playbook verify', 'npx playbook verify'),
        'utf8',
      );
    });
    const resAgent = runValidator(dirAgent);
    assert.notEqual(resAgent.code, 0, 'bare "npx playbook " in agents/ must fail validate-repo');
    assert.match(resAgent.stdout, /\[cli\] agents\/qa-auditor\.md contains bare "npx playbook "/);

    const dirSkill = sandbox((root) => {
      const p = path.join(root, 'skills', 'qa-auditor', 'SKILL.md');
      fs.writeFileSync(
        p,
        fs.readFileSync(p, 'utf8').replace('npx -y @gripm/playbook verify', 'npx playbook verify'),
        'utf8',
      );
    });
    const resSkill = runValidator(dirSkill);
    assert.notEqual(resSkill.code, 0, 'bare "npx playbook " in skills/ must fail validate-repo');
    assert.match(resSkill.stdout, /\[cli\] skills\/qa-auditor\/SKILL\.md contains bare "npx playbook "/);
  });
});

describe('manifest ⇄ FALLBACK_STACKS (PLAY-106)', () => {
  test('fails when a manifest stack file is missing from FALLBACK_STACKS', () => {
    const dir = sandbox((root) => {
      const p = path.join(root, 'scripts', 'lib', 'sync-classifier.mjs');
      fs.writeFileSync(
        p,
        fs.readFileSync(p, 'utf8').replace("    '.agents/stacks/nextjs/skills/nextjs-app-router/SKILL.md',\n", ''),
        'utf8',
      );
    });
    try {
      const { code, stdout } = runValidator(dir);
      assert.notEqual(code, 0);
      assert.match(stdout, /\[manifest\].*nextjs-app-router\/SKILL\.md \(stack "nextjs"\) is in the manifest but missing from FALLBACK_STACKS/);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  test('fails when a manifest stack key is missing from FALLBACK_STACKS', () => {
    const dir = sandbox((root) => {
      const p = path.join(root, 'scripts', 'lib', 'sync-classifier.mjs');
      fs.writeFileSync(
        p,
        fs.readFileSync(p, 'utf8').replace(/\s+mobile:\s*\[[\s\S]*?\],\n/, '\n'),
        'utf8',
      );
    });
    try {
      const { code, stdout } = runValidator(dir);
      assert.notEqual(code, 0);
      assert.match(stdout, /\[manifest\].*stack "mobile" is in the manifest but missing from FALLBACK_STACKS/);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  test('fails when FALLBACK_STACKS contains an extra stack key or extra file not in the manifest', () => {
    const dirExtraFile = sandbox((root) => {
      const p = path.join(root, 'scripts', 'lib', 'sync-classifier.mjs');
      fs.writeFileSync(
        p,
        fs.readFileSync(p, 'utf8').replace(
          "    '.agents/stacks/nextjs/skills/nextjs-app-router/SKILL.md',\n",
          "    '.agents/stacks/nextjs/skills/nextjs-app-router/SKILL.md',\n    '.agents/stacks/nextjs/EXTRA.md',\n",
        ),
        'utf8',
      );
    });
    try {
      const { code, stdout } = runValidator(dirExtraFile);
      assert.notEqual(code, 0);
      assert.match(stdout, /\[manifest\].*EXTRA\.md \(stack "nextjs"\) is in FALLBACK_STACKS but not in the manifest/);
    } finally {
      fs.rmSync(dirExtraFile, { recursive: true, force: true });
    }

    const dirExtraKey = sandbox((root) => {
      const p = path.join(root, 'scripts', 'lib', 'sync-classifier.mjs');
      fs.writeFileSync(
        p,
        fs.readFileSync(p, 'utf8').replace(
          'export const FALLBACK_STACKS = {\n',
          "export const FALLBACK_STACKS = {\n  ghost: ['.agents/stacks/ghost/STACK.md'],\n",
        ),
        'utf8',
      );
    });
    try {
      const { code, stdout } = runValidator(dirExtraKey);
      assert.notEqual(code, 0);
      assert.match(stdout, /\[manifest\].*stack "ghost" is in FALLBACK_STACKS but not in the manifest/);
    } finally {
      fs.rmSync(dirExtraKey, { recursive: true, force: true });
    }
  });
});

