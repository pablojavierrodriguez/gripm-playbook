---
id: PLAY-125
title: "Add declarative interactive states and screenshot capture to playbook audit-runtime"
status: done
releasedAt: "v3.5.0"
claimed_by: antigravity:dev-play-125
created_date: '2026-12-30'
updated_date: '2026-12-30'
labels:
  - "cli"
  - "ux"
  - "audit"
  - "runtime"
  - "mobile"
dependencies:
  - PLAY-124
priority: medium
type: feature
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
### Problem Statement
Many mobile and web UX regressions only appear inside dynamic interactive states - such as an open mobile navigation drawer, modal dialog, dropdown menu, or bottom sheet - that are hidden on initial page load.

### Bounded Scope & PO Decisions (Gate R1)
- Extend `.uxaudit.json` (`"runtime"`) with an optional declarative `states` array (e.g., `name`, `actions`: `click`, `focus`, `waitForSelector`, `waitMs`, scoped optionally to specific viewports/themes/locales).
- Execute all configured runtime UX invariants and optional screenshot capture (`--screenshots <dir>`) for each interactive state without leaking state across matrix combinations.
- Include interactive state metrics in `ux-runtime-baseline.json` for `--ratchet` non-regression enforcement.
- Keep zero runtime dependencies and all modules strictly under 500 LOC.

### Explicit Non-Goals
- General-purpose E2E testing DSL (assertions on business workflows, network mocking, or auth flows belong in Playwright/Vitest).
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria

<!-- AC:BEGIN -->
- [x] #1 `.uxaudit.json` (`"runtime"`) supports an optional declarative `states` array with safe bounded actions (`click`, `focus`, `waitForSelector`, `waitMs`) and viewport scoping.
- [x] #2 `playbook audit --url ...` (and `--cmd` / `--port`) evaluates runtime invariants and saves per-state screenshots when `--screenshots <dir>` is passed, isolating state cleanly between matrix runs.
- [x] #3 Interactive state metrics integrate with `ux-runtime-baseline.json` (`--update-baseline` and `--ratchet`) and emit clear diagnostics when a declared selector is missing or times out.
- [x] #4 Headless unit/integration tests cover state execution, timeout handling, and baseline ratcheting; all modules stay under 500 LOC and `npm run check:all` exits `0`.
<!-- AC:END -->
