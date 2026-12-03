/**
 * scripts/lib/doc-checks.mjs
 *
 * Documentation integrity checks: markdown links, skill frontmatter, and status vocabulary.
 */

import fs from 'node:fs';
import path from 'node:path';

export const MAX_SKILL_DESCRIPTION_LENGTH = 300;
const EM_OR_EN_DASH_RE = /[—–]/;

export function checkLlmsTxt(root, onFail) {
  const llmsPath = path.join(root, 'llms.txt');
  if (!fs.existsSync(llmsPath)) {
    onFail('llms', 'Root llms.txt is missing');
    return;
  }

  const content = fs.readFileSync(llmsPath, 'utf8');
  if (EM_OR_EN_DASH_RE.test(content)) {
    onFail('llms', 'llms.txt contains unicode em-dash or en-dash; use standard " - "');
  }

  for (const match of content.matchAll(/\[[^\]]*\]\(([^)]+)\)/g)) {
    const target = match[1];
    if (/^(https?:|mailto:|#)/.test(target)) continue;
    const clean = target.split('#')[0];
    if (!clean) continue;
    const resolved = path.resolve(root, clean);
    const relToRoot = path.relative(root, resolved);
    if (relToRoot.startsWith('..') || path.isAbsolute(relToRoot) || !fs.existsSync(resolved)) {
      onFail('llms', `llms.txt links to a missing path: ${target}`);
    }
  }
}

export function checkReadmeHygiene(root, onFail) {
  const readmePath = path.join(root, 'README.md');
  if (!fs.existsSync(readmePath)) return;
  const content = fs.readFileSync(readmePath, 'utf8');
  if (EM_OR_EN_DASH_RE.test(content)) {
    onFail('docs', 'README.md contains unicode em-dash or en-dash; use standard " - "');
  }
}

export function checkMarkdownLinks(root, onFail) {
  const files = [];
  const walk = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (entry.name === '.git' || entry.name === 'node_modules') continue;
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (entry.name.endsWith('.md')) files.push(path.relative(root, full));
    }
  };
  walk(root);

  for (const file of files) {
    const content = fs.readFileSync(path.join(root, file), 'utf8');
    for (const match of content.matchAll(/\[[^\]]*\]\(([^)]+)\)/g)) {
      const target = match[1];
      if (/^(https?:|mailto:|#)/.test(target)) continue;
      const clean = target.split('#')[0];
      if (!clean) continue;
      const resolved = path.resolve(path.dirname(path.join(root, file)), clean);
      if (!fs.existsSync(resolved)) onFail('links', `${file} links to a missing path: ${target}`);
    }
  }
}

const BARE_NPX_PLAYBOOK_RE = /\bnpx\s+playbook\s+/;

export function checkZeroInstallCliContract(root, onFail = null) {
  const errs = [];
  const report = (msg) => {
    errs.push(msg);
    if (onFail) onFail('cli', msg);
  };

  const candidates = [];
  const collectMd = (relDir) => {
    const abs = path.join(root, relDir);
    if (!fs.existsSync(abs)) return;
    for (const entry of fs.readdirSync(abs, { withFileTypes: true })) {
      if (entry.isFile() && entry.name.endsWith('.md')) {
        candidates.push(`${relDir}/${entry.name}`);
      }
    }
  };
  const collectSkills = (relDir) => {
    const abs = path.join(root, relDir);
    if (!fs.existsSync(abs)) return;
    for (const entry of fs.readdirSync(abs, { withFileTypes: true })) {
      if (!entry.isDirectory()) continue;
      const skillRel = `${relDir}/${entry.name}/SKILL.md`;
      if (fs.existsSync(path.join(root, skillRel))) candidates.push(skillRel);
    }
  };

  collectMd('agents');
  collectSkills('skills');
  collectSkills('.agents/skills');
  collectMd('.agents/workflows');
  collectMd('.claude/commands');

  for (const rel of candidates) {
    const content = fs.readFileSync(path.join(root, rel), 'utf8');
    if (BARE_NPX_PLAYBOOK_RE.test(content)) {
      report(
        `${rel} contains bare "npx playbook " invocation; use zero-install "npx -y @gripm/playbook " instead`,
      );
    }
  }

  return errs;
}

export function checkSkillFrontmatter(root, onFail, onWarn) {
  const dirs = ['.agents/skills'];
  const stacksDir = path.join(root, '.agents', 'stacks');
  if (fs.existsSync(stacksDir)) {
    for (const entry of fs.readdirSync(stacksDir, { withFileTypes: true })) {
      if (entry.isDirectory()) dirs.push(`.agents/stacks/${entry.name}/skills`);
    }
  }
  if (fs.existsSync(path.join(root, 'skills'))) {
    dirs.push('skills');
  }

  for (const dir of dirs) {
    const abs = path.join(root, dir);
    if (!fs.existsSync(abs)) continue;
    for (const entry of fs.readdirSync(abs, { withFileTypes: true })) {
      if (!entry.isDirectory()) continue;
      const rel = `${dir}/${entry.name}/SKILL.md`;
      const full = path.join(root, rel);
      if (!fs.existsSync(full)) {
        onFail('frontmatter', `${dir}/${entry.name}/ has no SKILL.md`);
        continue;
      }
      const content = fs.readFileSync(full, 'utf8');
      if (!content.startsWith('---\n') && !content.startsWith('---\r\n')) {
        onFail('frontmatter', `${rel} has no YAML frontmatter`);
        continue;
      }
      const normalized = content.replace(/\r\n/g, '\n');
      const end = normalized.indexOf('\n---', 4);
      if (end === -1) {
        onFail('frontmatter', `${rel} frontmatter is not closed`);
        continue;
      }
      const fm = normalized.slice(4, end);
      const name = fm.match(/^name:\s*(.+)$/m);
      const description = fm.match(/^description:\s*(.+)$/m);
      if (!name) onFail('frontmatter', `${rel} has no "name"`);
      else if (name[1].trim() !== entry.name) {
        onFail('frontmatter', `${rel} declares name "${name[1].trim()}" but lives in folder "${entry.name}"`);
      }
      if (!description) {
        onFail('frontmatter', `${rel} has no "description"`);
      } else {
        const desc = description[1].trim();
        if (desc.length < 40 && onWarn) {
          onWarn('frontmatter', `${rel} has a very short description; skill triggering depends on it`);
        }
        if (desc.length > MAX_SKILL_DESCRIPTION_LENGTH) {
          onFail(
            'frontmatter',
            `${rel} description exceeds ${MAX_SKILL_DESCRIPTION_LENGTH} characters (${desc.length}); skills.sh and marketplace discovery requires <= ${MAX_SKILL_DESCRIPTION_LENGTH}`,
          );
        }
        if (EM_OR_EN_DASH_RE.test(desc)) {
          onFail('frontmatter', `${rel} description contains unicode em-dash or en-dash; use standard " - "`);
        }
      }
    }
  }
}

export function validateStatusVocabulary(root, canonicalStatuses, onFail = null) {
  const errs = [];
  const report = (msg) => {
    errs.push(msg);
    if (onFail) onFail('status', msg);
  };
  const exists = (rel) => fs.existsSync(path.join(root, rel));
  const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');

  const banned = [
    { token: 'In Engineering', file: 'docs/sprints/SPRINT_SPEC_TEMPLATE.md' },
    { token: 'Passed QA', file: 'docs/sprints/SPRINT_SPEC_TEMPLATE.md' },
  ];
  for (const { token, file } of banned) {
    if (exists(file) && read(file).includes(token)) {
      report(`${file} still uses the legacy status name "${token}"`);
    }
  }

  if (!exists('.agents/STATE_MACHINE.md')) {
    report('.agents/STATE_MACHINE.md is missing');
    return errs;
  }
  const stateMachineText = read('.agents/STATE_MACHINE.md');

  const tableRows = [...stateMachineText.matchAll(/^\|\s*\*\*[^|]+\*\*\s*\|\s*`([a-z]+)`\s*\|/gm)].map((m) => m[1]);
  if (!tableRows.length) {
    report('STATE_MACHINE.md no longer has a parseable status table');
    return errs;
  }

  for (const status of canonicalStatuses) {
    if (!tableRows.includes(status)) {
      report(
        `.agents/STATE_MACHINE.md does not define "${status}" as a row in the status table. A token appearing elsewhere in the file is not a definition.`,
      );
    }
  }

  for (const row of tableRows) {
    if (!canonicalStatuses.includes(row)) {
      report(`STATE_MACHINE.md defines "${row}" as a status, but it is not in the canonical vocabulary`);
    }
  }

  if (/\|\s*`backlog`\s*\|/.test(stateMachineText)) {
    report('STATE_MACHINE.md lists "backlog" as a status. The backlog is the absence of status; refinement is a gate.');
  }

  const backlogDoc = 'docs/BACKLOG.md';
  if (exists(backlogDoc)) {
    const declared = read(backlogDoc)
      .split('\n')
      .filter((line) => /\*\*Status válidos:\*\*/.test(line) || /^\s*-\s+\*\*Status:\*\*/.test(line))
      .flatMap((line) => [...line.matchAll(/`([a-z]+)`/g)].map((m) => m[1]));

    for (const status of new Set(declared)) {
      if (!canonicalStatuses.includes(status)) {
        report(
          `${backlogDoc} publishes "${status}" as a valid status, but STATE_MACHINE.md does not define it. A project copying this document would use a status nothing handles.`,
        );
      }
    }
  }

  for (const doc of ['AGENTS.md', '.agents/TEAM_PLAYBOOK.md']) {
    if (!exists(doc)) continue;
    if (!read(doc).includes('STATE_MACHINE.md')) {
      report(`${doc} does not reference .agents/STATE_MACHINE.md - the state table must have a single source of truth`);
    }
  }

  return errs;
}
