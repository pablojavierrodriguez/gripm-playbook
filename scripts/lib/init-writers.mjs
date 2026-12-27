/**
 * scripts/lib/init-writers.mjs
 *
 * Filesystem writers for onboarding initialization: AGENTS.md parametrization,
 * harness adapters, .gripm/config.json, backlog/tasks/ pool, and package.json scripts.
 */

import fs from 'node:fs';
import path from 'node:path';
import { c } from './terminal.mjs';
import { getPlaybookVersion } from './hooks-manager.mjs';
import { isBaseTemplate, parametrizeAgentsMd, renderAdapters } from './adapters.mjs';
import {
  VALID_SCRIPTS,
  SCRIPT_DEFINITIONS,
  buildBoardConfig,
  mergeBoardConfig,
} from './selection.mjs';

export function parametrizeAgentsMdFile(repo, answers) {
  const file = path.join(repo, 'AGENTS.md');

  if (!fs.existsSync(file)) {
    console.error(`\n  ${c.red('✖')}  AGENTS.md was not created, nothing to parametrize. Check the sync output above.\n`);
    process.exitCode = 1;
    return false;
  }

  const content = fs.readFileSync(file, 'utf8');

  if (!isBaseTemplate(content)) {
    console.log(`  ${c.dim('•')} ${c.dim('preserved'.padEnd(10))} AGENTS.md ${c.dim('(custom file, left untouched)')}`);
    return true;
  }

  try {
    const next = parametrizeAgentsMd(content, {
      projectName: answers.projectName,
      language: answers.language,
      techStack: answers.techStack,
      tier: answers.tier,
      commitLanguage: answers.commitLanguage,
      roles: Boolean(answers.roles),
      stacks: answers.stacks,
    });
    fs.writeFileSync(file, next, 'utf8');
    console.log(`  ${c.green('✔')} ${c.green('parametrized'.padEnd(10))} AGENTS.md ${c.dim(`(${answers.tier} tier, ${answers.language})`)}`);
    return true;
  } catch (err) {
    console.error(`\n  ${c.red('✖')}  ${err.message}\n`);
    process.exitCode = 2;
    return false;
  }
}

export function writeAdapters(repo, answers, opts = {}) {
  const rendered = renderAdapters(answers.projectName, answers.harnesses, {
    tier: answers.tier,
    commitLanguage: answers.commitLanguage,
    stacks: answers.stacks,
  });
  const files = opts.skipAntigravityAgents
    ? rendered.filter((file) => !file.relativePath.startsWith('.agents/agents/'))
    : rendered;

  if (answers.harnesses.length === 0) {
    console.log(`  ${c.dim('•')} ${c.dim('adapters'.padEnd(10))} ${c.dim('none selected (0 harness adapters installed)')}`);
    return;
  }

  if (!files.length) {
    console.log(`  ${c.dim('•')} ${c.dim('adapters'.padEnd(10))} ${c.dim('antigravity reads AGENTS.md and .agents/, already installed')}`);
    return;
  }

  for (const file of files) {
    const target = path.join(repo, file.relativePath);
    const exists = fs.existsSync(target);

    if (exists && typeof file.mergeExisting === 'function') {
      const existingRaw = fs.readFileSync(target, 'utf8');
      const merged = file.mergeExisting(existingRaw);
      if (merged.ok) {
        if (!merged.changed) {
          console.log(`  ${c.dim('•')} ${c.dim('unchanged'.padEnd(10))} ${file.relativePath} ${c.dim('(AGENTS.md is canonical)')}`);
        } else {
          fs.writeFileSync(target, merged.content, 'utf8');
          console.log(`  ${c.green('✔')} ${c.green('merged'.padEnd(10))} ${file.relativePath} ${c.dim('(preserved existing settings; AGENTS.md is canonical)')}`);
        }
        continue;
      }
      if (!opts.force) {
        console.log(`  ${c.yellow('▲')} ${c.yellow('protected'.padEnd(10))} ${file.relativePath} ${c.dim(`(${merged.reason}; --force overwrites)`)}`);
        continue;
      }
    } else if (exists && !opts.force) {
      if (fs.readFileSync(target, 'utf8') === file.content) {
        console.log(`  ${c.dim('•')} ${c.dim('unchanged'.padEnd(10))} ${file.relativePath}`);
      } else {
        console.log(`  ${c.yellow('▲')} ${c.yellow('protected'.padEnd(10))} ${file.relativePath} ${c.dim('(local file kept, --force overwrites)')}`);
      }
      continue;
    }

    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, file.content, 'utf8');
    const note = file.relativePath === 'opencode.json' ? ` ${c.dim('(AGENTS.md is canonical)')}` : '';
    console.log(`  ${c.green('✔')} ${c.green('created'.padEnd(10))} ${file.relativePath}${note}`);
  }
}

export function writeBoardConfig(repo, answers, opts) {
  const dir = path.join(repo, '.gripm');
  const file = path.join(dir, 'config.json');

  if (fs.existsSync(file) && !opts.force) {
    try {
      const existing = JSON.parse(fs.readFileSync(file, 'utf8'));
      if (mergeBoardConfig(existing, answers, opts)) {
        fs.writeFileSync(file, `${JSON.stringify(existing, null, 2)}\n`, 'utf8');
        console.log(`  ${c.green('✔')} ${c.green('updated'.padEnd(10))} .gripm/config.json ${c.dim('(governance settings synced)')}`);
        return;
      }
    } catch {}
    console.log(`  ${c.dim('•')} ${c.dim('preserved'.padEnd(10))} .gripm/config.json ${c.dim('(existing board settings)')}`);
  } else {
    const config = buildBoardConfig(answers);
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(file, `${JSON.stringify(config, null, 2)}\n`, 'utf8');
    console.log(`  ${c.green('✔')} ${c.green('created'.padEnd(10))} .gripm/config.json ${c.dim('(Gripm Board)')}`);
  }
}

/** The item pool is part of tracked workflows or board setups. */
export function writeItemPool(repo) {
  const tasks = path.join(repo, 'backlog', 'tasks');
  if (!fs.existsSync(tasks)) {
    fs.mkdirSync(tasks, { recursive: true });
    console.log(`  ${c.green('✔')} ${c.green('created'.padEnd(10))} backlog/tasks/ ${c.dim('(item pool)')}`);
  }
}

export function addPlaybookScripts(repo, selectedScripts = null) {
  const pkgFile = path.join(repo, 'package.json');
  if (!fs.existsSync(pkgFile)) return;
  try {
    const pkg = JSON.parse(fs.readFileSync(pkgFile, 'utf8'));
    pkg.scripts = pkg.scripts || {};
    let added = 0;
    const allowed = Array.isArray(selectedScripts) ? selectedScripts : VALID_SCRIPTS;
    if (allowed.length === 0) {
      console.log(`  ${c.dim('•')} ${c.dim('skipped'.padEnd(10))} package.json ${c.dim('(no scripts selected)')}`);
      return;
    }
    const hasLocalPlaybook = Boolean(
      pkg.dependencies?.['@gripm/playbook'] ||
      pkg.devDependencies?.['@gripm/playbook'] ||
      fs.existsSync(path.join(repo, 'node_modules', '.bin', 'playbook')),
    );
    const version = getPlaybookVersion();
    for (const key of allowed) {
      const rawCmd = SCRIPT_DEFINITIONS[key];
      const cmd = rawCmd && !hasLocalPlaybook && rawCmd.startsWith('playbook ')
        ? `npx -y @gripm/playbook@${version} ${rawCmd.slice('playbook '.length)}`
        : rawCmd;
      if (cmd && !pkg.scripts[key]) {
        pkg.scripts[key] = cmd;
        added += 1;
      }
    }
    if (added > 0) {
      fs.writeFileSync(pkgFile, `${JSON.stringify(pkg, null, 2)}\n`, 'utf8');
      console.log(`  ${c.green('✔')} ${c.green('updated'.padEnd(10))} package.json ${c.dim(`(${added} playbook script${added > 1 ? 's' : ''} added)`)}`);
    } else {
      console.log(`  ${c.dim('•')} ${c.dim('preserved'.padEnd(10))} package.json ${c.dim('(scripts already present)')}`);
    }
  } catch {
    // Non-fatal if package.json cannot be parsed or modified
  }
}

export function renderCiWorkflow() {
  return [
    'name: Gripm Playbook Audit',
    '',
    'on:',
    '  push:',
    '    branches: [main, master]',
    '  pull_request:',
    '',
    'concurrency:',
    '  group: ${{ github.workflow }}-${{ github.head_ref || github.ref_name }}',
    "  cancel-in-progress: ${{ github.ref != 'refs/heads/main' }}",
    '',
    'permissions:',
    '  contents: read',
    '  security-events: write',
    '',
    'jobs:',
    '  audit:',
    '    runs-on: ubuntu-latest',
    '    steps:',
    '      - name: Checkout repository',
    '        uses: actions/checkout@v5',
    '',
    '      - name: Run Gripm Playbook Audit',
    '        uses: pablojavierrodriguez/gripm-playbook@v3',
    '        with:',
    "          strict: 'false'",
    "          upload-sarif: 'true'",
    "          sarif-file: 'gripm-playbook.sarif'",
    '',
  ].join('\n');
}

export function writeCiWorkflow(repo, opts = {}) {
  const relPath = '.github/workflows/gripm-audit.yml';
  const target = path.join(repo, relPath);
  const content = renderCiWorkflow();

  if (fs.existsSync(target) && !opts.force) {
    if (fs.readFileSync(target, 'utf8') === content) {
      console.log(`  ${c.dim('•')} ${c.dim('unchanged'.padEnd(10))} ${relPath}`);
    } else {
      console.log(`  ${c.yellow('▲')} ${c.yellow('protected'.padEnd(10))} ${relPath} ${c.dim('(local file kept, --force overwrites)')}`);
    }
    return;
  }

  const existed = fs.existsSync(target);
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, content, 'utf8');
  console.log(`  ${c.green('✔')} ${c.green((existed ? 'updated' : 'created').padEnd(10))} ${relPath} ${c.dim('(GitHub Actions + SARIF)')}`);
}
