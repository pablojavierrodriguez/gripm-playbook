import fs from 'node:fs';
import path from 'node:path';

async function readStdin() {
  if (process.stdin.isTTY) return '';
  let raw = '';
  for await (const chunk of process.stdin) raw += chunk;
  return raw;
}

function resolveWorkspaces(payload) {
  const candidates = [];
  if (typeof payload?.cwd === 'string' && payload.cwd.trim()) {
    candidates.push(payload.cwd.trim());
  }
  if (typeof payload?.workspacePath === 'string' && payload.workspacePath.trim()) {
    candidates.push(payload.workspacePath.trim());
  }
  if (Array.isArray(payload?.workspacePaths)) {
    for (const p of payload.workspacePaths) {
      if (typeof p === 'string' && p.trim()) candidates.push(p.trim());
    }
  }
  if (candidates.length === 0) {
    candidates.push(process.cwd());
  }
  return candidates;
}

function isPlaybookWorkspace(dir) {
  try {
    if (fs.existsSync(path.join(dir, '.gripm'))) return true;
    if (fs.existsSync(path.join(dir, '.agents', 'TEAM_PLAYBOOK.md'))) return true;
  } catch {
    return false;
  }
  return false;
}

async function main() {
  const raw = await readStdin();
  let payload = {};
  try {
    payload = raw.trim() ? JSON.parse(raw) : {};
  } catch {
    payload = {};
  }

  const active = resolveWorkspaces(payload).some(isPlaybookWorkspace);
  if (!active) {
    process.stdout.write('{}\n');
    return;
  }

  process.stdout.write(`${JSON.stringify({
    injectSteps: [
      {
        systemMessage: {
          systemMessage: 'Gripm Playbook active - follow .agents/TEAM_PLAYBOOK.md and run verification gates before handoff.',
        },
      },
    ],
  })}\n`);
}

main().catch(() => {
  process.stdout.write('{}\n');
  process.exit(0);
});
