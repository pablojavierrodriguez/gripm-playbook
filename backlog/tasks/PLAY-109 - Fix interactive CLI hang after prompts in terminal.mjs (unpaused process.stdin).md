---
id: PLAY-109
title: "Fix interactive CLI hang after prompts in terminal.mjs (unpaused process.stdin)"
status: ready
created_date: '2026-12-21'
updated_date: '2026-12-21'
labels:
  - bug
  - cli
  - sync
  - init
dependencies: []
priority: high
type: bug
claimed_by: "antigravity:0edb4890-3232-4bd3-ab9e-1c64c2bddd5e"
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
### Bug Summary
When running `playbook sync` (`scripts/sync-playbook.mjs`) interactively in a TTY (for example, `npm run playbook:sync` in `@gripm/board` when prompted to overwrite locally modified files), the script completes all file writes, updates `.gripm/playbook-lock.json`, and prints the final summary, but the Node.js process **never exits** and hangs indefinitely until manually killed (`SIGINT`/`SIGTERM`).

### Root Cause
In `scripts/lib/terminal.mjs` (`readLine()`, lines 55-72):
- Attaching `process.stdin.on('data', onData)` implicitly switches `process.stdin` into flowing mode (`resume()`), which keeps an active referenced TTY handle in the Node.js event loop.
- When `cleanup()` runs after receiving input or EOF, it only removes the listeners (`process.stdin.off('data', onData)` and `process.stdin.off('end', onEnd)`) without calling `process.stdin.pause()`.
- Because `sync-playbook.mjs` (and any other interactive CLI flow using `promptConfirm`, `promptText`, `promptSelect`, or `promptMultiSelect`) sets `process.exitCode` and lets Node exit naturally instead of forcing `process.exit()`, the lingering resumed `stdin` handle prevents process termination.

### Reproduction Steps
1. In any consumer repo with at least one locally modified framework file (e.g., `/home/pabrodriguez/dev/gripm`), run `npm run playbook:sync` in a PTY/TTY.
2. Answer all `Overwrite locally modified ...? [y/N]` prompts.
3. Observe that the `Summary` block and `Files with local changes` notice print completely, yet the process remains alive indefinitely instead of returning to the shell (blocking chained commands like `npm run playbook:sync && npm run backlog:check`).

### Expected Fix
- Explicitly call `process.stdin.resume()` before attaching listeners in `readLine()` (if needed) and call `process.stdin.pause()` inside `cleanup()` in `scripts/lib/terminal.mjs`.
- Verify all interactive prompt helpers (`promptText`, `promptConfirm`, `promptSelect`, `promptMultiSelect`) work sequentially across multiple prompts in the same process and allow the Node.js event loop to drain cleanly once the final prompt resolves.
- Add a regression test verifying that a child process running interactive prompts exits cleanly without hanging after the final answer.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 `readLine()` in `scripts/lib/terminal.mjs` pauses `process.stdin` in `cleanup()` after resolving data or EOF so no open stdin handle keeps the event loop alive.
- [x] #2 Sequential interactive prompts (2+ consecutive calls to `promptConfirm` / `promptText` / `promptSelect`) still read all answers reliably without dropping buffered lines or hanging.
- [x] #3 Running `node scripts/sync-playbook.mjs` interactively with prompts exits cleanly with the expected exit code (`0` or `1`) immediately after printing the summary.
- [x] #4 Automated regression test added covering clean process exit after interactive prompts, and full `npm test` + `npm run validate` pass with 0 errors.
<!-- AC:END -->
