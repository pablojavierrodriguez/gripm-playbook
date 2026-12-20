---
id: PLAY-097
title: "Hooks de ciclo de vida cross-platform opt-in (hooks.json) y preparacion de Antigravity Marketplace"
status: done
created_date: '2026-11-24'
updated_date: '2026-12-20'
labels:
  - "antigravity"
  - "hooks"
  - "marketplace"
  - "wave-2"
  - "epic-antigravity-plugin"
dependencies:
  - "PLAY-096"
priority: low
type: feature
releasedAt: "v3.0.0"
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
### Problem Statement
Antigravity plugins support synchronous lifecycle hooks via root `hooks.json` (`SessionStart`, `PreToolUse`, `PostToolUse`, `Stop`), which can mechanically enforce safety gates (such as prompting `force_ask` before `git push` or `deploy:prod`). However, hooks execute synchronously in the agent loop and run via `cmd /c` on Windows (`sh -c` on Unix), so premature or heavy hooks risk latency, false positives in unrelated repos, and cross-platform breakage.

### Exploratory Scope & Architecture Sketch (Wave 2 - Deferred)
- Ship an **opt-in** `hooks.json` directly at the plugin root (`enabled: false` by default) backed exclusively by tiny cross-platform Node scripts (`node ./hooks/<script>.mjs`, zero bash dependency, < 50 ms execution).
- Candidate hooks to evaluate after Wave 1 field feedback:
  1. `PreToolUse` (`matcher: "run_command"`): intercept destructive or unauthorized `git push` / `npm run deploy:prod` commands and return `{"decision": "force_ask", "reason": "..."}`.
  2. `SessionStart`: silent no-op unless the workspace contains `.gripm/` or `.agents/TEAM_PLAYBOOK.md`, injecting at most 1 concise status line.
- Explicitly **avoid** synchronous `PostToolUse` test/lint runners and aggressive `Stop` loop-blocking hooks.
- Prepare official Antigravity Marketplace submission checklist (public Git repo hygiene, screenshots/prompts, strict validation, maintainer metadata).
- **Note:** Kept in `ideas` pending real-world feedback from `PLAY-095` and `PLAY-096` and Gate R1 refinement.

### Technical Blast Radius
- `hooks.json` (plugin root)
- `hooks/*.mjs`
- `scripts/lib/antigravity-plugin.mjs`
- `tests/commands-plugin.test.mjs`
- Marketplace submission docs
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria

<!-- AC:BEGIN -->
- [x] #1 `hooks.json` sits at the plugin root (native Antigravity requirement, never nested in `hooks/hooks.json`) with `enabled: false` by default so zero hooks fire without explicit user opt-in.
- [x] #2 All hook handlers use portable Node `.mjs` commands reading camelCase JSON from `stdin` and writing valid hook JSON to `stdout` in < 100 ms on both Windows (`cmd /c`) and Linux/macOS (`sh -c`).
- [x] #3 No blocking `PostToolUse` test/lint runners or aggressive `Stop` hooks are shipped; `SessionStart` is a silent no-op outside Gripm/Playbook repositories.
- [x] #4 Cross-platform unit tests verify stdin/stdout hook contracts and `agy plugin validate --strict` passes for Marketplace submission.
<!-- AC:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Gather Wave 1 plugin feedback (`PLAY-095`, `PLAY-096`) and pass Gate R1 on which safety hooks deliver high signal with zero false positives.
2. Implement lightweight Node `.mjs` hook handlers (`PreToolUse` git/deploy guard and conditional `SessionStart` probe) parsing camelCase `stdin` payloads cleanly.
3. Add root `hooks.json` (disabled by default) to the plugin bundle and add contract tests verifying Windows and POSIX execution plus < 100 ms latency.
4. Complete Antigravity Marketplace review checklist and validate with `agy plugin validate --strict`.
<!-- SECTION:PLAN:END -->
