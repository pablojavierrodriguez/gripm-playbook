---
id: PLAY-101
title: "Corregir schema de agentes nativos Antigravity, validacion no circular y bypass en hook PreToolUse"
status: done
created_date: '2026-12-02'
updated_date: '2026-12-20'
labels:
  - "antigravity"
  - "plugin"
  - "agents"
  - "hooks"
  - "adr"
dependencies:
  - "PLAY-095"
  - "PLAY-096"
  - "PLAY-097"
  - "PLAY-100"
priority: high
type: bug
milestone: "v3.0.0"
claimed_by: "antigravity:pe-play-101"
releasedAt: "v3.0.0"
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
### Problem Statement
1. **Invalid `commandExecutionPolicy: none` in Antigravity agents:** `agents/market-researcher.md` and `agents/product-designer.md` (rendered by `scripts/lib/antigravity-agents.mjs`) declare `commandExecutionPolicy: none`, which is not in Antigravity's valid enum (`off | auto | eager | sandbox`). As a result, Antigravity silently drops both subagents at runtime.
2. **Circular agent validation:** `scripts/lib/antigravity-plugin.mjs` only compares `agents/*.md` byte-for-byte against `renderAntigravityAgents()` without validating frontmatter fields against Antigravity's schema, letting invalid values pass CI.
3. **Standalone plugin Read First paths & tool allowlists:** Bundled global plugin agents (`tier: lite`) instruct reading `AGENTS.md` and `.agents/...` files that do not exist in uninitialized workspaces, and `pm-orchestrator` omits `ask_question`, `manage_subagents`, and `search_web`.
4. **PreToolUse hook regex bypass & missing `git commit` guard:** `hooks/pre-tool-use.mjs` only matches single-letter short flags before `git push` (`git --no-pager push` bypasses it) and does not guard `git commit` (PO approved Option A: guard both `git ... push` and `git ... commit` with `force_ask`).

### Bounded Scope
- Fix `commandExecutionPolicy: off`, `pm-orchestrator` tool allowlist, and portable plugin-mode `Read First` guidance in `scripts/lib/antigravity-agents.mjs`.
- Add strict non-circular YAML frontmatter schema validation for `agents/*.md` in `scripts/lib/antigravity-plugin.mjs`.
- Harden `hooks/pre-tool-use.mjs` to match short and long git flags before `push` and `commit`.
- Author `docs/adr/README.md` and `docs/adr/ADR-001-antigravity-plugin-agent-schema-and-boundaries.md`, and update `docs/ANTIGRAVITY_MARKETPLACE.md`.
- Add mutation-verified regression tests in `tests/commands-plugin.test.mjs`.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria

<!-- AC:BEGIN -->
- [x] #1 `scripts/lib/antigravity-agents.mjs` and synced `agents/*.md` use `commandExecutionPolicy: off` (never `none`) for `market-researcher` and `product-designer`, add `ask_question`, `manage_subagents`, and `search_web` to `pm-orchestrator`, and use portable plugin-mode `Read First` instructions for bundled `agents/*.md`.
- [x] #2 `scripts/lib/antigravity-plugin.mjs` validates `agents/*.md` YAML frontmatter non-circularly (name kebab-case matching filename, non-empty description, boolean `mainAgent`/`subagent`, valid `model` in `inherit|flash|pro`, valid `commandExecutionPolicy` in `off|auto|eager|sandbox`, non-empty `tools`, and every declared `skills` entry existing in `skills/<name>/SKILL.md`).
- [x] #3 `hooks/pre-tool-use.mjs` returns `force_ask` for `git push` and `git commit` even with short or long git flags (e.g. `git --no-pager push`, `git -c k=v commit`, `git --git-dir=.git push`) and `{}` for safe commands.
- [x] #4 `docs/adr/README.md`, `docs/adr/ADR-001-antigravity-plugin-agent-schema-and-boundaries.md`, and updated `docs/ANTIGRAVITY_MARKETPLACE.md` document the agent schema contract, hook coverage, and non-circular validation invariant with zero em/en-dashes.
- [x] #5 Regression tests in `tests/commands-plugin.test.mjs` cover every fix and `node --test tests/commands-plugin.test.mjs` passes with exit 0.
<!-- AC:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Update `scripts/lib/antigravity-agents.mjs` for valid `commandExecutionPolicy: off`, `pm-orchestrator` tools, and plugin-mode `Read First` wording.
2. Add non-circular frontmatter validation in `scripts/lib/antigravity-plugin.mjs` and regenerate `agents/*.md`.
3. Harden `hooks/pre-tool-use.mjs` for short/long git flags on `push` and `commit`.
4. Author `docs/adr/README.md`, `docs/adr/ADR-001-antigravity-plugin-agent-schema-and-boundaries.md`, and update `docs/ANTIGRAVITY_MARKETPLACE.md`.
5. Add regression tests in `tests/commands-plugin.test.mjs` and verify green.
<!-- SECTION:PLAN:END -->
