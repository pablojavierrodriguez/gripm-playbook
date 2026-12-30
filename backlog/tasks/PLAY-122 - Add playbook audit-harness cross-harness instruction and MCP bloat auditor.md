---
id: PLAY-122
title: "Add playbook audit-harness cross-harness instruction and MCP bloat auditor"
status: done
releasedAt: "v3.4.0"
claimed_by: "antigravity:35bf2ca6-601a-4b85-9298-23f9fac351c5"
created_date: '2026-12-26'
updated_date: '2026-12-26'
labels:
  - "cli"
  - "audit"
  - "unhobble"
  - "harness-engineering"
dependencies: []
priority: high
type: feature
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
### Problem Statement
Bloated repository instruction files (`AGENTS.md`, `CLAUDE.md`, `.cursorrules`, `.github/copilot-instructions.md`), excessive all-caps compliance boosters (`MUST`, `NEVER`, `CRITICAL`, `PROHIBITED`, `PROHIBIDO`, `NUNCA`), broken file/script references, and oversized MCP server configurations degrade agent accuracy and inflate token costs across all harnesses.

### Bounded Scope & PO Decisions (Gate R1)
- Add a cross-harness deterministic command `playbook audit-harness` (with `--json`, `--strict`, and `--max-lines <n>` options) that inspects repository agent instruction files and MCP configs (`.mcp.json`, `.cursor/mcp.json`, `.vscode/mcp.json`):
  - **HARNESS-001 (`instruction-bloat`):** Warns when an instruction file exceeds 150 lines (error when > 300 lines or custom `--max-lines`).
  - **HARNESS-002 (`all-caps-boosters`):** Flags high density of compliance booster tokens (`MUST`, `NEVER`, `CRITICAL`, `PROHIBITED`, `ALWAYS`, `NUNCA`, `PROHIBIDO`, `OBLIGATORIO`) outside code fences (warning at >= 5, error at >= 15).
  - **HARNESS-003 (`broken-doc-reference`):** Detects backticked repo paths or npm script references in instruction files that do not exist in the repo or `package.json`.
  - **HARNESS-004 (`mcp-config-bloat`):** Warns when a project MCP config registers an excessive number of eager MCP servers (> 5 servers) that risk context bloat.
  - **HARNESS-005 (`duplicate-instruction-files`):** Warns when multiple non-symlinked full instruction files (`AGENTS.md` + `CLAUDE.md` + `.cursorrules`) diverge with large duplicated prose (> 80 lines each) instead of delegating to one canonical source.
- Register `HARNESS-001`..`HARNESS-005` in the error catalog so `playbook explain HARNESS-001` works offline.
- Keep all new and modified modules strictly under 500 LOC.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria

<!-- AC:BEGIN -->
- [x] #1 `playbook audit-harness` scans repository instruction files and MCP config files and reports structured findings for `HARNESS-001` through `HARNESS-005`.
- [x] #2 `--json` emits valid structured JSON with summary counts and findings; `--strict` exits `1` on errors (and `0` on clean repos).
- [x] #3 `HARNESS-001`..`HARNESS-005` are registered in the error catalog and `playbook explain HARNESS-001`..`HARNESS-005` print actionable remediation guidance offline.
- [x] #4 Code blocks inside Markdown instruction files do not trigger false positives for `HARNESS-002` or `HARNESS-003`.
- [x] #5 Headless tests cover all 5 rules, clean-repo exit 0, `--json`, `--strict`, and `explain`; all files stay under 500 LOC and full test suite + strict repo audit pass.
<!-- AC:END -->
