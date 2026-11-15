---
description: Run repository health, file budget (< 1000 LOC), and anti-slop diagnostic (Standalone or Tracked mode).
argument-hint: "[--strict | --path <dir> | TASK-ID]"
---

# /audit-health - Repo Health, Modularity & Anti-Slop Diagnostic

Target options: `$ARGUMENTS` (optional flags such as `--strict`, `--path <dir>`, or a `TASK-ID` for scoped review).

## Read First

- `.agents/skills/principal-engineer/SKILL.md`
- `.agents/skills/principal-engineer/references/oxlint-anti-slop.md`

## Execution Protocol

1. **Run Repository Health & Anti-Slop Scan:**
   - Execute `npx -y @gripm/playbook audit-repo` (append `--strict`, `--format json`, or `--json` when requested) to inspect:
     - Deterministic Health Score (0 - 100)
     - Quality suppressions (`@ts-ignore`, `@ts-nocheck`, `eslint-disable`, stray `console.log`)
     - Debt marker density (`TODO`, `FIXME`, `HACK`, `BUG`, `XXX`)
2. **Run File Budget & Modularity Check (< 1000 LOC):**
   - Execute `npx -y @gripm/playbook check-loc` (append `--strict`, `--json`, or `--format json` when requested).
   - Identify God-files (>= 1000 LOC) and files approaching the boundary (500 - 999 LOC) that mix UI, domain rules, state, and persistence.
3. **Check Type Discipline & Test Integrity:**
   - Scan touched or flagged modules for chained type evasions (`as unknown as`, `as any as`), bare `: any`, or module-wide mock overrides (`vi.mock()` / `jest.mock()`).
4. **Deliver Prioritized Remediation Plan:**
   - Report the health score, exact `file:line` / LOC metrics, and concrete module extraction boundaries (target 150 - 500 LOC per module).

## Operating Modes

- **Standalone Mode (Default - no `backlog/tasks/` required):**
  - Run diagnostics directly against the workspace and output the health report and refactoring recommendations in chat or PR review without requiring `backlog/tasks/`.
- **Tracked Mode (Opt-in when `backlog/tasks/` or `.gripm/` is present):**
  - When `@gripm/board` MCP is active, also call `gripm_get_repo_health` to cross-check configured `.gripm/config.json` `audit` thresholds.
  - Surface >= 1000 LOC debt to the PO to decide whether to decompose immediately within the active task or create a prioritized `status: draft` refactoring task in `backlog/tasks/`.
