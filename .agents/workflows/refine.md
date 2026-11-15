---
description: Run Gate R1 structured requirement refinement and generate measurable Acceptance Criteria (Standalone or Tracked mode).
argument-hint: "[feature description, PR scope, or TASK-ID]"
---

# /refine - Gate R1 Refinement & Acceptance Criteria

Target scope: `$ARGUMENTS` (if empty, inspect the current conversation goal or draft item, or ask the user what requirement to refine).

## Read First

- `.agents/skills/pm-orchestrator/SKILL.md`
- `.agents/TEAM_PLAYBOOK.md`
- `DOMAIN.md` (if present in the project)

## Execution Protocol (Gate R1)

Work cannot enter implementation until every Gate R1 requirement is resolved explicitly:

1. **Repository Health Baseline (when modifying an existing repo):**
   - In Standalone Mode, run `npx @gripm/playbook audit-repo --quiet` to detect God-files (>= 1000 LOC) or anti-slop debt in the blast radius.
   - In Tracked Mode with `@gripm/board` MCP active, call `gripm_get_repo_health`.
2. **Structured Refinement Interview:**
   - Surface and resolve ambiguities by inquiry rather than assumption: edge cases, empty/loading/error states, fallbacks, authorization boundaries, trade-offs, and explicit negative scope.
   - Ask concise, high-leverage questions before locking the spec if critical decisions remain open.
3. **Gate R1 Deliverables:**
   - **Problem Statement:** written from the user perspective, not implementation internals.
   - **Bounded Scope:** explicit In-Scope and Out-of-Scope lists.
   - **Measurable Acceptance Criteria:** testable `- [ ] #1 ...` statements verifiable by code, tests, or CLI assertions.
   - **Priority & Operating Mode:** classify as Mode 1 (Surgical Focus), Mode 2 (Tactical Duo), or Mode 3 (Full Flow).
   - **Architecture & Modularity Plan:** boundaries, contracts, and < 1000 LOC file budget if introducing a new module or flow.

## Operating Modes

- **Standalone Mode (Default - no `backlog/tasks/` required):**
  - Emit the refined Gate R1 specification and `- [ ] #N` Acceptance Criteria directly in the conversation plan, PR description, or external issue tracker (GitHub Issues, Linear, Jira). Never force creation of `backlog/tasks/`.
- **Tracked Mode (Opt-in when `backlog/tasks/` or `.gripm/` is present):**
  - Draft or update `backlog/tasks/<ID> - <slug>.md` with canonical YAML frontmatter (`status: draft`), `<!-- SECTION:DESCRIPTION:BEGIN/END -->`, and `<!-- AC:BEGIN/END -->` checkboxes.
  - Reconcile the backlog index (`gripm_sync_backlog` via MCP, or `npm run backlog:sync` if configured) and confirm readiness for `npx @gripm/playbook gate start <ID>`.
