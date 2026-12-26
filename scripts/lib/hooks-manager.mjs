/**
 * scripts/lib/hooks-manager.mjs
 *
 * Non-destructive, idempotent manager for zero-token deterministic hooks:
 * - Git target: .husky/pre-push (when .husky/ exists) or .git/hooks/pre-push
 * - Claude Code target: .claude/settings.json (Stop & TaskCompleted hooks)
 */

import fs from 'node:fs';
import path from 'node:path';

export const GIT_BEGIN_MARKER = '# gripm-playbook:begin';
export const GIT_END_MARKER = '# gripm-playbook:end';
export const CLAUDE_MANAGED_MARKER = '# gripm-playbook:managed';
export const VALID_TARGETS = ['git', 'claude', 'all'];
export const CLAUDE_HOOK_EVENTS = ['Stop', 'TaskCompleted'];

export function buildVerifyCommand({ strict = false, hasLocalPlaybook = false } = {}) {
  const args = strict ? 'verify --strict' : 'verify';
  const base = hasLocalPlaybook ? `playbook ${args}` : `npx -y @gripm/playbook ${args}`;
  return `${base} ${CLAUDE_MANAGED_MARKER}`;
}

export function detectLocalPlaybook(repoDir) {
  const pkgPath = path.join(repoDir, 'package.json');
  if (fs.existsSync(path.join(repoDir, 'node_modules', '.bin', 'playbook'))) return true;
  if (!fs.existsSync(pkgPath)) return false;
  try {
    const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
    return Boolean(pkg?.dependencies?.['@gripm/playbook'] || pkg?.devDependencies?.['@gripm/playbook']);
  } catch {
    return false;
  }
}

export function resolveGitHookPath(repoDir) {
  const huskyDir = path.join(repoDir, '.husky');
  if (fs.existsSync(huskyDir) && fs.statSync(huskyDir).isDirectory()) {
    return { kind: 'husky', absPath: path.join(huskyDir, 'pre-push'), relPath: '.husky/pre-push' };
  }
  const gitDir = path.join(repoDir, '.git');
  if (fs.existsSync(gitDir) && fs.statSync(gitDir).isDirectory()) {
    return { kind: 'git', absPath: path.join(gitDir, 'hooks', 'pre-push'), relPath: '.git/hooks/pre-push' };
  }
  return null;
}

export function renderGitHookBlock({ strict = false } = {}) {
  const args = strict ? 'verify --strict' : 'verify';
  return [
    GIT_BEGIN_MARKER,
    'if [ -x ./node_modules/.bin/playbook ]; then',
    `  ./node_modules/.bin/playbook ${args}`,
    'elif command -v playbook >/dev/null 2>&1; then',
    `  playbook ${args}`,
    'else',
    `  npx -y @gripm/playbook ${args}`,
    'fi',
    GIT_END_MARKER,
  ].join('\n');
}

function escapeRegExp(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

const MANAGED_BLOCK_RE = new RegExp(
  `${escapeRegExp(GIT_BEGIN_MARKER)}[\\s\\S]*?${escapeRegExp(GIT_END_MARKER)}`,
  'g',
);

export function hasManagedGitBlock(content) {
  return typeof content === 'string' && content.includes(GIT_BEGIN_MARKER) && content.includes(GIT_END_MARKER);
}

export function mergeGitHookContent(existingContent, { strict = false } = {}) {
  const block = renderGitHookBlock({ strict });
  if (!existingContent) {
    return `#!/usr/bin/env sh\n\n${block}\n`;
  }
  const normalized = existingContent.replace(/\r\n/g, '\n');
  if (hasManagedGitBlock(normalized)) {
    const replaced = normalized.replace(MANAGED_BLOCK_RE, block);
    return replaced.endsWith('\n') ? replaced : `${replaced}\n`;
  }
  const trimmedEnd = normalized.replace(/\n+$/, '');
  return `${trimmedEnd}\n\n${block}\n`;
}

export function stripGitHookContent(existingContent) {
  if (!existingContent || !hasManagedGitBlock(existingContent)) {
    return { changed: false, empty: false, content: existingContent || '' };
  }
  const normalized = existingContent.replace(/\r\n/g, '\n');
  const stripped = normalized.replace(MANAGED_BLOCK_RE, '').replace(/\n{3,}/g, '\n\n').trim();
  const withoutShebang = stripped.replace(/^#!\/[^\n]*\n?/, '').trim();
  if (!withoutShebang) {
    return { changed: true, empty: true, content: '' };
  }
  return { changed: true, empty: false, content: `${stripped}\n` };
}

function isManagedClaudeHookEntry(entry) {
  if (!entry || typeof entry !== 'object') return false;
  if (typeof entry.command === 'string' && entry.command.includes(CLAUDE_MANAGED_MARKER)) return true;
  if (Array.isArray(entry.hooks)) {
    return entry.hooks.some(
      (h) => h && typeof h === 'object' && typeof h.command === 'string' && h.command.includes(CLAUDE_MANAGED_MARKER),
    );
  }
  return false;
}

export function mergeClaudeSettings(existingSettings, { strict = false, hasLocalPlaybook = false } = {}) {
  const base = existingSettings && typeof existingSettings === 'object' && !Array.isArray(existingSettings)
    ? structuredClone(existingSettings)
    : {};
  const hooks = base.hooks && typeof base.hooks === 'object' && !Array.isArray(base.hooks)
    ? { ...base.hooks }
    : {};
  const command = buildVerifyCommand({ strict, hasLocalPlaybook });
  const managedEntry = { hooks: [{ type: 'command', command }] };

  for (const eventName of CLAUDE_HOOK_EVENTS) {
    const existingList = Array.isArray(hooks[eventName]) ? hooks[eventName] : [];
    const preserved = existingList.filter((item) => !isManagedClaudeHookEntry(item));
    hooks[eventName] = [...preserved, managedEntry];
  }

  base.hooks = hooks;
  return base;
}

export function stripClaudeSettings(existingSettings) {
  if (!existingSettings || typeof existingSettings !== 'object' || Array.isArray(existingSettings)) {
    return { changed: false, settings: existingSettings || {} };
  }
  const next = structuredClone(existingSettings);
  if (!next.hooks || typeof next.hooks !== 'object' || Array.isArray(next.hooks)) {
    return { changed: false, settings: next };
  }

  let changed = false;
  for (const eventName of CLAUDE_HOOK_EVENTS) {
    if (!Array.isArray(next.hooks[eventName])) continue;
    const before = next.hooks[eventName].length;
    const filtered = next.hooks[eventName].filter((item) => !isManagedClaudeHookEntry(item));
    if (filtered.length !== before) {
      changed = true;
      if (filtered.length === 0) {
        delete next.hooks[eventName];
      } else {
        next.hooks[eventName] = filtered;
      }
    }
  }

  if (changed && Object.keys(next.hooks).length === 0) {
    delete next.hooks;
  }

  return { changed, settings: next };
}

function readJsonSafe(absPath) {
  if (!fs.existsSync(absPath)) return { exists: false, raw: null, data: null, error: null };
  const raw = fs.readFileSync(absPath, 'utf8');
  try {
    return { exists: true, raw, data: JSON.parse(raw), error: null };
  } catch (err) {
    return { exists: true, raw, data: null, error: err.message };
  }
}

export function getHooksStatus(repoDir, target = 'all') {
  const root = path.resolve(repoDir || process.cwd());
  const status = { repo: root, target };

  if (target === 'all' || target === 'git') {
    const resolved = resolveGitHookPath(root);
    if (!resolved) {
      status.git = { available: false, installed: false, path: null, kind: null, strict: false };
    } else {
      const exists = fs.existsSync(resolved.absPath);
      const content = exists ? fs.readFileSync(resolved.absPath, 'utf8') : '';
      const installed = hasManagedGitBlock(content);
      const strict = installed && /verify --strict/.test(content);
      status.git = { available: true, installed, path: resolved.relPath, kind: resolved.kind, strict };
    }
  }

  if (target === 'all' || target === 'claude') {
    const absPath = path.join(root, '.claude', 'settings.json');
    const parsed = readJsonSafe(absPath);
    if (parsed.error) {
      status.claude = { available: true, installed: false, path: '.claude/settings.json', events: [], error: parsed.error };
    } else {
      const hooks = parsed.data?.hooks || {};
      const events = CLAUDE_HOOK_EVENTS.filter(
        (ev) => Array.isArray(hooks[ev]) && hooks[ev].some((item) => isManagedClaudeHookEntry(item)),
      );
      const strict = events.length > 0 && JSON.stringify(hooks).includes('verify --strict');
      status.claude = {
        available: true,
        installed: events.length === CLAUDE_HOOK_EVENTS.length,
        partial: events.length > 0 && events.length < CLAUDE_HOOK_EVENTS.length,
        path: '.claude/settings.json',
        events,
        strict,
      };
    }
  }

  return status;
}

export function installHooks(repoDir, { target = 'all', dryRun = false, strict = false } = {}) {
  const root = path.resolve(repoDir || process.cwd());
  const actions = [];

  if (target === 'all' || target === 'git') {
    const resolved = resolveGitHookPath(root);
    if (!resolved) {
      actions.push({ target: 'git', status: 'skipped', path: null, reason: 'No .git/ or .husky/ directory detected' });
    } else {
      const existed = fs.existsSync(resolved.absPath);
      const prev = existed ? fs.readFileSync(resolved.absPath, 'utf8') : '';
      const next = mergeGitHookContent(prev, { strict });
      const changed = !existed || prev.replace(/\r\n/g, '\n') !== next;
      if (changed && !dryRun) {
        fs.mkdirSync(path.dirname(resolved.absPath), { recursive: true });
        fs.writeFileSync(resolved.absPath, next, { encoding: 'utf8', mode: 0o755 });
        fs.chmodSync(resolved.absPath, 0o755);
      }
      actions.push({
        target: 'git',
        status: !changed ? 'unchanged' : existed ? 'updated' : 'created',
        path: resolved.relPath,
        dryRun,
      });
    }
  }

  if (target === 'all' || target === 'claude') {
    const absPath = path.join(root, '.claude', 'settings.json');
    const parsed = readJsonSafe(absPath);
    if (parsed.error) {
      actions.push({ target: 'claude', status: 'error', path: '.claude/settings.json', reason: `Invalid JSON: ${parsed.error}` });
    } else {
      const hasLocalPlaybook = detectLocalPlaybook(root);
      const merged = mergeClaudeSettings(parsed.data || {}, { strict, hasLocalPlaybook });
      const nextRaw = `${JSON.stringify(merged, null, 2)}\n`;
      const changed = !parsed.exists || parsed.raw.replace(/\r\n/g, '\n') !== nextRaw;
      if (changed && !dryRun) {
        fs.mkdirSync(path.dirname(absPath), { recursive: true });
        fs.writeFileSync(absPath, nextRaw, 'utf8');
      }
      actions.push({
        target: 'claude',
        status: !changed ? 'unchanged' : parsed.exists ? 'updated' : 'created',
        path: '.claude/settings.json',
        dryRun,
      });
    }
  }

  return { ok: !actions.some((a) => a.status === 'error'), repo: root, target, dryRun, strict, actions };
}

export function uninstallHooks(repoDir, { target = 'all', dryRun = false } = {}) {
  const root = path.resolve(repoDir || process.cwd());
  const actions = [];

  if (target === 'all' || target === 'git') {
    const resolved = resolveGitHookPath(root);
    if (!resolved || !fs.existsSync(resolved.absPath)) {
      actions.push({ target: 'git', status: 'unchanged', path: resolved?.relPath || null, reason: 'Hook not installed' });
    } else {
      const prev = fs.readFileSync(resolved.absPath, 'utf8');
      const stripped = stripGitHookContent(prev);
      if (!stripped.changed) {
        actions.push({ target: 'git', status: 'unchanged', path: resolved.relPath, reason: 'No managed block found' });
      } else {
        if (!dryRun) {
          if (stripped.empty) {
            fs.unlinkSync(resolved.absPath);
          } else {
            fs.writeFileSync(resolved.absPath, stripped.content, 'utf8');
          }
        }
        actions.push({
          target: 'git',
          status: stripped.empty ? 'removed' : 'cleaned',
          path: resolved.relPath,
          dryRun,
        });
      }
    }
  }

  if (target === 'all' || target === 'claude') {
    const absPath = path.join(root, '.claude', 'settings.json');
    const parsed = readJsonSafe(absPath);
    if (!parsed.exists) {
      actions.push({ target: 'claude', status: 'unchanged', path: '.claude/settings.json', reason: 'File not present' });
    } else if (parsed.error) {
      actions.push({ target: 'claude', status: 'error', path: '.claude/settings.json', reason: `Invalid JSON: ${parsed.error}` });
    } else {
      const stripped = stripClaudeSettings(parsed.data);
      if (!stripped.changed) {
        actions.push({ target: 'claude', status: 'unchanged', path: '.claude/settings.json', reason: 'No managed hooks found' });
      } else {
        const nextRaw = `${JSON.stringify(stripped.settings, null, 2)}\n`;
        if (!dryRun) {
          fs.writeFileSync(absPath, nextRaw, 'utf8');
        }
        actions.push({ target: 'claude', status: 'cleaned', path: '.claude/settings.json', dryRun });
      }
    }
  }

  return { ok: !actions.some((a) => a.status === 'error'), repo: root, target, dryRun, actions };
}
