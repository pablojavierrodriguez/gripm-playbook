---
id: PLAY-116
title: "Add baseline ratchet mode and explicit absorbed-debt visibility to audit:ux"
status: done
releasedAt: "v3.2.0"
claimed_by: "antigravity:35bf2ca6-601a-4b85-9298-23f9fac351c5"
created_date: '2026-12-24'
updated_date: '2026-12-25'
labels:
  - "audit-ux"
  - "quality"
  - "ratchet"
dependencies: []
priority: medium
type: enhancement
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
### Problem Statement
`audit-ux-code.cjs` with a JSON baseline can silently absorb dozens of legacy warnings (e.g. 85 absorbed warnings) while reporting a clean green pass, creating a false sense of hygiene and no mechanical pressure to pay down absorbed debt.

### Bounded Scope
- Surface absorbed baseline debt count prominently in both human CLI output and `--json` summary (never silent green when absorbed > 0).
- Add `--ratchet` mode to `audit-ux-code.cjs`:
  - Fails if new findings appear (same as strict).
  - When previously baselined findings are fixed (baseline shrinks), automatically tightens `.ux-audit-baseline.json` (or reports stale baseline entries in `--ratchet --check` CI mode) so technical debt can only move downward.
- Out-of-Scope: Full AST semantic primitive rules (tracked separately).
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria

<!-- AC:BEGIN -->
- [x] #1 `audit-ux-code.cjs` prominently reports absorbed baseline debt count in CLI output whenever `absorbed > 0`.
- [x] #2 `audit-ux-code.cjs --ratchet` tightens the baseline automatically when baselined findings are resolved, and `--ratchet --check` exits non-zero if stale baseline entries remain unpruned.
- [x] #3 Headless tests in `tests/audit-ux.test.mjs` verify absorbed-debt visibility and ratchet tightening behavior, and `npm run check:all` passes with exit code 0.
<!-- AC:END -->
