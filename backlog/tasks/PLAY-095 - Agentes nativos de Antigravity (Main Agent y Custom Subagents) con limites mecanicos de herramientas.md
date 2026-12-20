---
id: PLAY-095
title: "Agentes nativos de Antigravity (Main Agent y Custom Subagents) con limites mecanicos de herramientas"
status: done
created_date: '2026-11-24'
updated_date: '2026-12-20'
labels:
  - "antigravity"
  - "agents"
  - "subagents"
  - "harnesses"
  - "epic-antigravity-plugin"
dependencies:
  - "PLAY-079"
priority: high
type: feature
milestone: "v3.1.0"
releasedAt: "v3.0.0"
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
### Problem Statement
In `scripts/lib/adapters.mjs`, Antigravity currently generates zero native agent files (unlike Claude Code's `.claude/agents/*.md`), and `.agents/TEAM_PLAYBOOK.md` still relies on prose instructions over generic `invoke_subagent` (`self` / `research`). Modern Antigravity supports native Markdown agents (`agents/<name>.md`) with execution symmetry (`mainAgent` / `subagent`), asynchronous background subagents, workspace isolation (`share` / `branch`), and mechanical `tools` allowlists.

### Bounded Scope & Decisions (Gate R1)
- **In-Scope:**
  - Generate 6 native Antigravity agent definitions from a pure renderer in `scripts/lib/harness-templates.mjs` (wired in `scripts/lib/adapters.mjs` and `scripts/sync-playbook.mjs` when `antigravity` harness is active, plus bundled for the plugin in `PLAY-096`), keeping `.agents/skills/` as Single Source of Truth (referencing `skills/<role>` without duplicating `SKILL.md` prose):
    1. `pm-orchestrator.md`: `mainAgent: true`, `subagent: false`, `model: inherit` (entry point selectable via UI selector / `agy --agent pm-orchestrator`; delegates asynchronously to specialist subagents).
    2. `principal-engineer.md`: `mainAgent: true`, `subagent: true`, `model: inherit`, `commandExecutionPolicy: sandbox`, read/edit/write/terminal tools; supports parallel SDD via `workspace: share` or `branch`.
    3. `qa-auditor.md`: `mainAgent: true`, `subagent: true`, `model: inherit`, `commandExecutionPolicy: sandbox`, strict mechanical read-only + terminal allowlist (NO `edit_file`, `write_file`, or source-mutating tools) to enforce the Blind QA Boundary mechanically.
    4. `product-designer.md`: `mainAgent: false`, `subagent: true`, `model: inherit`, read-first/design-spec toolset (no application source edits).
    5. `market-researcher.md`: `mainAgent: false`, `subagent: true`, `model: flash`, read-only + web search tools (no edits, no terminal).
    6. `release-management.md`: `mainAgent: true`, `subagent: true`, `model: inherit`, `commandExecutionPolicy: sandbox`, release verification and git/deploy workflow.
  - Design the renderer schema so it integrates cleanly with future canonical `.agents/agents/` compilation (`PLAY-084`) without being blocked by `PLAY-084` (currently in `ideas`).
  - Update `.agents/TEAM_PLAYBOOK.md` Per-Harness Mapping Table (Antigravity row) to reference native custom subagents (`TypeName` matching role names + `Workspace: "share"` / `"branch"`).
  - Respect governance tiers (`lite`, `standard`, `strict`) so `lite` agents use Standalone Mode (`npx playbook verify`) without requiring `backlog/tasks/`.
- **Out-of-Scope:**
  - Rewriting core role `SKILL.md` bodies.
  - `commandExecutionPolicy: eager`.
  - Cross-harness compiler for Cursor/Copilot/OpenCode (tracked in `PLAY-084`) or specialist opt-in catalog (tracked in `PLAY-085`).

### Technical Blast Radius
- `scripts/lib/harness-templates.mjs`
- `scripts/lib/adapters.mjs`
- `scripts/init.mjs`
- `scripts/sync-playbook.mjs`
- `.agents/TEAM_PLAYBOOK.md`
- `.playbook-manifest.json`
- `tests/tiers-adapters.test.mjs`
- `tests/validate-repo.test.mjs`
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria

<!-- AC:BEGIN -->
- [x] #1 `scripts/lib/harness-templates.mjs` exports `renderAntigravityAgents({ tier, commitLanguage })` generating all 6 `.agents/agents/*.md` files (`pm-orchestrator`, `principal-engineer`, `qa-auditor`, `product-designer`, `market-researcher`, `release-management`) with valid Antigravity YAML frontmatter (`name`, `description`, `mainAgent`, `subagent`, `model`, `commandExecutionPolicy`, `tools`, `skills`).
- [x] #2 `qa-auditor.md` and `market-researcher.md` enforce mechanical least-privilege tool allowlists with zero source-editing tools (`edit_file`, `write_file` absent), and `pm-orchestrator.md` declares `mainAgent: true` and `subagent: false`.
- [x] #3 `renderAdapters()` in `scripts/lib/adapters.mjs` emits `.agents/agents/*.md` for the `antigravity` harness (tier-aware for `lite`, `standard`, `strict`, without duplicating `SKILL.md` prose and with zero em/en-dashes), while `--harnesses none` still produces zero harness adapter files.
- [x] #4 `.agents/TEAM_PLAYBOOK.md` Per-Harness Mapping Table updates the Antigravity row to document native custom subagents (`agents/*.md`), `mainAgent` selection (`agy --agent pm-orchestrator`), and `Workspace: "share"` / `"branch"` async delegation.
- [x] #5 Unit and CLI integration tests in `tests/tiers-adapters.test.mjs` verify frontmatter schema, read-only tool enforcement on `qa-auditor`/`market-researcher`, tier alignment, lockfile provenance preservation, and `npm run check:all` exits 0.
<!-- AC:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Audit `renderClaudeAgents()` in `scripts/lib/harness-templates.mjs` and define a shared role metadata matrix (roles, tier commands, skill pointers) so Claude and Antigravity renderers stay aligned without duplication.
2. Implement `renderAntigravityAgents({ tier, commitLanguage })` in `scripts/lib/harness-templates.mjs` producing `.agents/agents/<role>.md` with official Antigravity frontmatter fields (`name`, `description`, `mainAgent`, `subagent`, `model`, `commandExecutionPolicy`, `tools`, `skills`), strictly omitting write/edit tools from `qa-auditor`, `product-designer`, and `market-researcher`.
3. Wire `antigravity` in `renderAdapters()` (`scripts/lib/adapters.mjs`) so `init` and `sync` emit `.agents/agents/*.md` when `antigravity` is selected, while keeping `--harnesses none` (`[]`) strictly adapter-free.
4. Update `.agents/TEAM_PLAYBOOK.md` (Per-Harness Mapping Table, Antigravity row) to reference native custom agents and asynchronous subagent invocation.
5. Add comprehensive unit and `init`/`sync` tests in `tests/tiers-adapters.test.mjs` verifying all 6 agents across `lite`/`standard`/`strict`, zero em/en-dashes, and provenance protection on local user edits.
6. Run `npm run check:all` and confirm exit code 0.
<!-- SECTION:PLAN:END -->
