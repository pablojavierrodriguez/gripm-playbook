---
description: Run fast product discovery, competitive benchmark research, and domain edge-case analysis (Standalone or Tracked mode).
argument-hint: "[feature, product problem, or TASK-ID]"
---

# /discover - Product Discovery & Benchmark Research

Target scope: `$ARGUMENTS` (if empty, inspect the current branch/context or ask the user for the product question or feature idea).

## Read First

- `.agents/skills/market-researcher/SKILL.md`
- `.agents/skills/pm-orchestrator/SKILL.md`
- `.agents/TEAM_PLAYBOOK.md` (Context Isolation Contract)

## Execution Protocol

Dispatch or execute in a **read-only research context** (`market-researcher`, zero application code edits):

1. **Reference Benchmark (>= 3 products):**
   - Compare the problem against at least 3 leading products in the domain (chosen by problem proximity, not brand fame).
   - Capture how each handles: empty states, latency perception (skeletons, optimistic UI), complex input ergonomics, micro-feedback, and information density.
2. **Domain Edge-Case Matrix:**
   - Filter all 7 families into concrete design and engineering decisions:
     - **Volume:** zero, one, many, pagination/virtualization threshold.
     - **Unit & format:** currencies, timezones, locales, decimal separators.
     - **Temporal cycle:** billing/reporting rollovers, time-window boundaries.
     - **Relationships:** cascading deletes, orphan references, unlinking.
     - **Partiality:** partial completions, drafts, cancellations.
     - **Concurrency:** simultaneous edits, double-submit idempotency.
     - **Access restrictions:** read-only views, tenant boundaries, auth guards.
3. **Codebase & Architecture Check (when inside an existing repo):**
   - Inspect existing patterns, schemas, and domain rules (`DOMAIN.md` or `.agents/rules/` if present) before proposing new abstractions.

## Operating Modes

- **Standalone Mode (Default - no `backlog/tasks/` required):**
  - Deliver the `[RESEARCH]` brief (3+ benchmark table, filtered edge-case matrix, and recommended bounded In-Scope / Out-of-Scope) directly in the response, RFC, or PR/issue draft. Do not create `backlog/tasks/` files.
- **Tracked Mode (Opt-in when `backlog/tasks/` or `.gripm/` is present):**
  - If a `TASK-ID` or active sprint spec is provided, record the `[RESEARCH]` brief and edge-case decisions in the task description or sprint spec to prepare Gate R1 refinement (use `gripm_list_tasks` / `gripm_update_task` if `@gripm/board` MCP is active).

## Next Step

Hand off the `[RESEARCH]` brief to `/refine` to resolve open ambiguities and generate measurable Acceptance Criteria.
