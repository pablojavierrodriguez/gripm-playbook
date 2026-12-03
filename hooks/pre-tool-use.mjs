async function readStdin() {
  if (process.stdin.isTTY) return '';
  let raw = '';
  for await (const chunk of process.stdin) raw += chunk;
  return raw;
}

const GIT_VALUE_FLAGS = new Set([
  '-C', '-c', '--git-dir', '--work-tree', '--namespace',
  '--exec-path', '--super-prefix', '--config-env', '--attr-source',
]);
const DEPLOY_PROD_RE = /\b(?:npm|pnpm|yarn|bun)\s+(?:run\s+)?deploy:prod\b/i;

function tokenizeSegments(cmd) {
  const segments = [];
  let tokens = [];
  let cur = '';
  let quote = null;
  const pushToken = () => { if (cur) { tokens.push(cur); cur = ''; } };
  const pushSeg = () => { pushToken(); if (tokens.length) { segments.push(tokens); tokens = []; } };
  for (let i = 0; i < cmd.length; i += 1) {
    const ch = cmd[i];
    if (quote) {
      if (ch === '\\' && quote === '"' && i + 1 < cmd.length) cur += cmd[++i];
      else if (ch === quote) quote = null;
      else cur += ch;
      continue;
    }
    if (ch === '"' || ch === "'") { quote = ch; continue; }
    if (ch === ';' || ch === '\n' || ch === '|') { pushSeg(); continue; }
    if (ch === '&' && cmd[i + 1] === '&') { pushSeg(); i += 1; continue; }
    if (/\s/.test(ch)) { pushToken(); continue; }
    cur += ch;
  }
  pushSeg();
  return segments;
}

function detectGuardedGitAction(cmd) {
  for (const seg of tokenizeSegments(cmd)) {
    let idx = 0;
    while (idx < seg.length && (/^[A-Za-z_][A-Za-z0-9_]*=/.test(seg[idx]) || seg[idx] === 'env' || seg[idx] === 'command')) {
      idx += 1;
    }
    if (idx >= seg.length) continue;
    const bin = seg[idx].replace(/^.*[/\\]/, '').toLowerCase();
    if (bin !== 'git' && bin !== 'git.exe') continue;
    for (let i = idx + 1; i < seg.length; i += 1) {
      const tok = seg[i];
      if (GIT_VALUE_FLAGS.has(tok)) { i += 1; continue; }
      if (tok.startsWith('-')) continue;
      const sub = tok.toLowerCase();
      if (sub === 'push' || sub === 'commit') return sub;
      break;
    }
  }
  return null;
}

async function main() {
  const raw = await readStdin();
  let payload = {};
  try { payload = raw.trim() ? JSON.parse(raw) : {}; } catch { payload = {}; }

  const toolName = String(payload?.toolCall?.name ?? '');
  if (toolName && toolName !== 'run_command') {
    process.stdout.write('{}\n');
    return;
  }

  const args = payload?.toolCall?.args || {};
  const cmd = String(args.CommandLine ?? args.commandLine ?? args.command ?? '');

  const gitAction = detectGuardedGitAction(cmd);
  if (gitAction) {
    process.stdout.write(`${JSON.stringify({
      decision: 'force_ask',
      reason: `Gripm Playbook safety gate - git ${gitAction} requires explicit user confirmation.`,
    })}\n`);
    return;
  }
  if (DEPLOY_PROD_RE.test(cmd)) {
    process.stdout.write(`${JSON.stringify({
      decision: 'force_ask',
      reason: 'Gripm Playbook safety gate - production deploy (deploy:prod) requires explicit user confirmation.',
    })}\n`);
    return;
  }
  process.stdout.write('{}\n');
}

main().catch(() => { process.stdout.write('{}\n'); process.exit(0); });
