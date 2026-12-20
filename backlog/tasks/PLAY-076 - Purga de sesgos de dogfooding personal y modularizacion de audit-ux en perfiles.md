---
id: PLAY-076
title: "Purga de sesgos de dogfooding personal y modularizacion de audit-ux en perfiles"
status: done
created_date: '2026-11-14'
updated_date: '2026-12-20'
labels:
  - "ux"
  - "audit"
  - "modularity"
  - "epic-2-universal-core"
dependencies: []
priority: high
type: refactor
milestone: "v3.0.0"
claimed_by: "antigravity:dev-85100317"
releasedAt: "v3.0.0"
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
### Problem Statement
`code-level-ux-auditor` and `scripts/ux-rules.json` bundle 20 rules into a single flat catalog where universal web/accessibility bugs (like `UX-010` unnamed icon buttons or `UX-015` viewport zoom locks) are mixed with rules specific to mobile bottom-nav shell architectures (`UX-006` `pb-32`, `UX-018`, `UX-019` `BottomNav`, `UX-020`) and editorial preferences (`UX-014` anti-em-dash). External teams adopting the auditor on desktop web apps, design systems, or non-BottomNav layouts face opinionated rules that feel tailored only to the author's personal apps.

### Bounded Scope & Decisions (Gate R1)
- **In-Scope:**
  - Categorize `scripts/ux-rules.json` signatures into explicit profiles (`web-core`, `mobile-shell`, `editorial-hygiene`) while keeping every `UX-001`..`UX-020` ID intact.
  - Allow `.uxaudit.json` and `npx playbook audit --profile <name>` to select profiles (defaulting to `web-core` when mobile stack is not active, or `all` in strict full mode).
  - Review all core `SKILL.md` files to replace project-specific idioms (e.g. LATAM-only defaults, BottomNav assumptions, `gripm` internal conventions) with universal engineering standards.
- **Out-of-Scope:**
  - Deleting or renumbering any existing `UX-001`..`UX-020` rule.
- **PO Approval (Gate R1):** Default profile is `web-core`; `mobile-shell` is automatically included when a mobile stack is active; `all` activates every profile (`web-core` + `mobile-shell` + `editorial-hygiene`). Target release: `@gripm/playbook` `v3.0.0` (Wave 1).
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria

<!-- AC:BEGIN -->
- [x] #1 Each rule in `scripts/ux-rules.json` declares a profile category (`web-core`, `mobile-shell`, or `editorial-hygiene`) while preserving all `UX-001`..`UX-020` IDs and severities.
- [x] #2 `scripts/audit-ux-code.cjs` and `.uxaudit.json` support filtering by profile (`--profile web-core | mobile-shell | editorial-hygiene | all`) without breaking existing consumers.
- [x] #3 Core `SKILL.md` files are audited and cleaned of personal project biases so examples and rules apply universally across web, backend, CLI, and mobile projects.
- [x] #4 Unit tests in `tests/audit-ux.test.mjs` verify profile filtering and backward compatibility; `npm run check:all` exits 0.
<!-- AC:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Add `profile` metadata to every signature in `scripts/ux-rules.json` and update `scripts/lib/catalog-validator.mjs`.
2. Add `--profile` CLI flag and `.uxaudit.json` `profiles` config support in `scripts/audit-ux-code.cjs`.
3. Clean personal project biases across core `SKILL.md` files while keeping `validate-repo.mjs` parity intact.
4. Add unit tests in `tests/audit-ux.test.mjs` and run `npm run check:all`.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
- Categorized all 20 canonical UX rules (`UX-001`..`UX-020`) in `scripts/ux-rules.json`: `web-core` (15 rules), `mobile-shell` (`UX-006`, `UX-018`, `UX-019`, `UX-020`), and `editorial-hygiene` (`UX-014`), validated by `scripts/validate-repo.mjs` and `scripts/lib/catalog-validator.mjs`.
- Extracted profile resolution, CLI `--profile` / `--profile=` parsing, mobile stack detection (`@capacitor/*`, `react-native`, `expo`, `@ionic/*`, `playbook-lock.json` `stacks`, `.agents/stacks/mobile/STACK.md`), and catalog printing into `scripts/lib/ux-profiles.cjs`, keeping all modules under 500 LOC.
- Default profile resolution activates `web-core` (plus `mobile-shell` when mobile signals exist); `--strict` activates all 3 profiles unless `--profile` or `.uxaudit.json` `profiles` overrides.
- Scoped `BottomNav` / `Bottom Sheet` / frontend-only / LATAM-only phrasing across core `SKILL.md` files (`code-level-ux-auditor`, `product-designer`, `market-researcher`, `pm-orchestrator`, `principal-engineer`, `qa-auditor`) while keeping `validate-repo.mjs` and `tests/validate-repo.test.mjs` invariants intact.
- Verified with `npm run check:all` (514/514 tests across 105 suites passing, 0 LOC warnings across 25 source files, Manifest v2.10.0 consistent).
<!-- SECTION:NOTES:END -->
