---
id: PLAY-084
title: "Especificacion canonica de agentes y compilador multi-harness (.agents/agents/)"
status: ideas
created_date: '2026-11-15'
updated_date: '2026-11-15'
labels:
  - "agents"
  - "harnesses"
  - "compiler"
  - "epic-agents-suite"
dependencies:
  - "PLAY-079"
priority: medium
type: feature
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
### Problem Statement
Currently `@gripm/playbook` hardcodes 4 static role definitions exclusively for Claude Code (`.claude/agents/*.md` in `scripts/lib/harness-templates.mjs`), while Cursor (`.cursor/agents/`), GitHub Copilot (`.github/agents/*.agent.md`), and OpenCode (`.opencode/agents/`) do not receive native agent profiles. Furthermore, agent definitions are not modeled as composable units referencing Skills, Stack Packs, permissions, and isolation boundaries.

### Exploratory Scope & Architecture Sketch
- **Definition of a Gripm Agent:** An isolated, least-privilege execution unit composed of 5 declarative pieces: (1) I/O contract, (2) context/worktree isolation, (3) tool & write-permission boundary, (4) linked `skills[]` and `stacks[]` (referenced, never copied), and (5) deterministic `auditors[]` + optional `gripm-mcp` / `memoryScopes[]` hooks.
- **Canonical Source:** Store harness-agnostic definitions in `.agents/agents/<name>.md` with YAML frontmatter.
- **Multi-Harness Compiler:** Extend `scripts/lib/harness-templates.mjs` and `scripts/lib/adapters.mjs` with pure renderers targeting Claude Code, Cursor, GitHub Copilot, and OpenCode (keeping `.agents/agents/` + `TEAM_PLAYBOOK.md` for Antigravity/Windsurf/fallback). Expose compiled agents in `.claude-plugin/plugin.json`.
- **Standalone Graceful Degradation:** When `@gripm/board` / `gripm-mcp` is absent, omit MCP instructions and bind CLI auditors (`npx @gripm/playbook verify`, `audit`, `check-loc`).
- **Dependencies:** Intra-repo `PLAY-079` (Context Isolation Contract & multi-harness adapters). Note: still in `ideas` pending Gate R1 refinement and effort sizing.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria

<!-- AC:BEGIN -->
- [ ] #1 Canonical `.agents/agents/<name>.md` schema is defined and documented (YAML frontmatter: `name`, `description`, `mode`, `isolation`, `permissions`, `skills`, `stacks`, `auditors`, `mcpTools`, `memoryScopes`).
- [ ] #2 `scripts/lib/harness-templates.mjs` and `scripts/lib/adapters.mjs` compile canonical agent profiles natively into `.claude/agents/*.md`, `.cursor/agents/*.md`, `.github/agents/*.agent.md`, and `.opencode/agents/*.md`, plus `.claude-plugin/plugin.json`.
- [ ] #3 Compiled agents degrade gracefully in Standalone Mode (omitting `gripm-mcp` clauses and defaulting to CLI auditors when `@gripm/board` is not configured) without duplicating `SKILL.md` or `AGENTS.md` prose.
- [ ] #4 Unit and adapter snapshot tests verify multi-harness agent compilation and `npm run check:all` exits 0.
<!-- AC:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Define the canonical `.agents/agents/<name>.md` YAML frontmatter + Markdown contract schema and parser helper under `scripts/lib/`.
2. Replace hardcoded agent strings in `scripts/lib/harness-templates.mjs` with pure target compilers for Claude Code, Cursor, Copilot, and OpenCode (supporting optional Gripm Suite enrichment context).
3. Wire agent compilation into `scripts/lib/adapters.mjs`, `scripts/init.mjs`, `scripts/sync-playbook.mjs`, and `.claude-plugin/plugin.json`.
4. Add unit tests covering all 4 target formats, standalone degradation, and idempotent sync.
<!-- SECTION:PLAN:END -->
