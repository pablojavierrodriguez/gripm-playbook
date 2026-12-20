---
id: PLAY-062
title: "Add VS Code Copilot, OpenCode, and no-harness support to init"
status: done
created_date: '2026-11-04'
updated_date: '2026-12-20'
labels: []
dependencies: []
priority: medium
type: feature
milestone: "v3.0.0"
claimed_by: "antigravity:dev-85100317"
releasedAt: "v3.0.0"
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
### Problem Statement
Playbook init currently offers adapters only for Antigravity, Cursor, and Claude Code. Users of VS Code Copilot and OpenCode cannot select native harness support, and an empty harness selection cannot be represented distinctly from the Antigravity default.

### Discovery Scope
- Identify the canonical instruction and adapter surfaces for VS Code Copilot and OpenCode while keeping AGENTS.md and .agents/ as the canonical source of governance.
- Define how explicit no-harness mode differs from the current implicit Antigravity default.
- Keep this capability in Playbook so all consumers, including Gripm, receive the same support.

### Out of Scope
- Changing Gripm's `--init` flow; Gripm integration is tracked separately in DEV-361.
- Duplicating the canonical agent rules into harness-specific files.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria

<!-- AC:BEGIN -->
- [x] #1 Research and document the supported native instruction surfaces for VS Code Copilot and OpenCode and how they point to the canonical Playbook instructions.
- [x] #2 The product decision explicitly distinguishes an omitted harness selection (default behavior) from an explicit no-harness selection.
- [x] #3 After refinement, `playbook init` can list and select VS Code Copilot and OpenCode using native adapters without duplicating governance content.
- [x] #4 After refinement, `playbook init` can explicitly install no harness adapters without silently falling back to Antigravity.
- [x] #5 Tests cover each new adapter and the explicit no-harness behavior; `npm run check:all` passes.
<!-- AC:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Research canonical VS Code Copilot and OpenCode instruction formats and decide adapter boundaries.
2. Define CLI semantics for omitted harnesses versus explicit none.
3. Implement and test adapters, CLI parsing, documentation, and backwards-compatible defaults.
<!-- SECTION:PLAN:END -->

## Decision & Design Notes

- **VS Code Copilot (`copilot`, alias `vscode-copilot` -> `copilot`):** Writes `.github/copilot-instructions.md` as a thin, tier-aware pointer to `AGENTS.md` (via relative link `../AGENTS.md`), `.agents/`, active stack packs, commit policy, and verification commands. Full governance rules are never duplicated.
- **OpenCode (`opencode`):** Generates or non-destructively merges `opencode.json` with `"$schema": "https://opencode.ai/config.json"` and `"instructions"` pointing to `.agents/rules/*.md`, `.agents/skills/**/SKILL.md`, tier-appropriate `.agents/TEAM_PLAYBOOK.md` / `.agents/STATE_MACHINE.md`, and active stack `STACK.md` files. OpenCode reads `AGENTS.md` natively as canonical, so `AGENTS.md` is not duplicated inside `instructions`, and existing user keys (`model`, `theme`, `mcp`, custom `instructions`, `$schema`) are preserved without clobbering.
- **Omitted vs. Explicit `none` Semantics:**
  - Omitted `--harness` / `--harnesses` resolves via `resolveDefaultHarnesses(existingLock)`: uses `existingLock.harnesses` when saved (including `[]`), or falls back to `['antigravity']` only on fresh repos / legacy lockfiles without `harnesses`.
  - Explicit `--harnesses none` / `--harness none` / `--no-harness` / interactive `none` installs zero harness adapters (`harnesses: []`), persists `harnesses: []` in `.gripm/playbook-lock.json`, and never falls back to `antigravity` during `init` or subsequent `sync`. Combining `none` with other harnesses fails with exit code 2 (`INVALID_SELECTION`).
