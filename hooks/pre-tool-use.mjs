async function readStdin() {
  if (process.stdin.isTTY) return '';
  let raw = '';
  for await (const chunk of process.stdin) raw += chunk;
  return raw;
}

const GUARDED_RULES = [
  {
    pattern: /\bgit\b(?:\s+-[A-Za-z](?:\s+\S+)?)*\s+push\b/i,
    reason: 'Gripm Playbook safety gate - git push requires explicit user confirmation.',
  },
  {
    pattern: /\b(?:npm|pnpm|yarn|bun)\s+(?:run\s+)?deploy:prod\b/i,
    reason: 'Gripm Playbook safety gate - production deploy (deploy:prod) requires explicit user confirmation.',
  },
];

async function main() {
  const raw = await readStdin();
  let payload = {};
  try {
    payload = raw.trim() ? JSON.parse(raw) : {};
  } catch {
    payload = {};
  }

  const toolName = String(payload?.toolCall?.name ?? '');
  if (toolName && toolName !== 'run_command') {
    process.stdout.write('{}\n');
    return;
  }

  const args = payload?.toolCall?.args || {};
  const cmd = String(args.CommandLine ?? args.commandLine ?? args.command ?? '');

  for (const rule of GUARDED_RULES) {
    if (rule.pattern.test(cmd)) {
      process.stdout.write(`${JSON.stringify({
        decision: 'force_ask',
        reason: rule.reason,
      })}\n`);
      return;
    }
  }

  process.stdout.write('{}\n');
}

main().catch(() => {
  process.stdout.write('{}\n');
  process.exit(0);
});
