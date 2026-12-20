---
id: PLAY-094
title: "Inner-loop targeted tests, single outer-loop gate, Coverage Ratchet e Inspect Setup First"
status: done
created_date: '2026-11-21'
updated_date: '2026-12-20'
labels:
  - "principal-engineer"
  - "qa-auditor"
  - "testing"
  - "dx"
dependencies: []
priority: medium
type: feature
claimed_by: "antigravity:709cbbf0-805c-458f-98d1-787b96a50a6d"
releasedAt: "v3.0.0"
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
### Problem Statement
Real-world adoption of `@gripm/playbook` in a scaled repository (171 test files, 1,107 test cases) exposed three testing scalability and hygiene gaps across `qa-auditor` and `principal-engineer`:
1. `qa-auditor/SKILL.md` estimates `npm test` at `< 2s`, which only holds on small projects. Once a repository grows past 150+ JSDOM/Happy-DOM integration files, a full suite takes 3 - 5 minutes, and agents often chain `npm test`, `npm run test:coverage`, and the final master gate (`check:all` / `playbook gate`), triggering 2 - 3 redundant full-suite runs (10 - 15 minutes and timeout risk).
2. The Verification Pyramid checks pass/fail and `< 1000 LOC`, but defines no mechanical **Coverage Ratchet** (`thresholds` blocking regressions on `lines`, `branches`, `functions`, and `statements` scoped strictly to application code) to prevent silent coverage erosion across sprints.
3. Section 9.2 ("Mandatory reuse before creation") in `principal-engineer/SKILL.md` did not explicitly cover test setups, causing agents authoring new `.test.tsx` files to duplicate global polyfills (`window.matchMedia`, `ResizeObserver`, `localStorage`, `scrollIntoView`), stubs, or manual provider wrappers already configured in `setupFiles` or shared `test-utils`.

### Bounded Scope & Decisions (Gate R1)
- **In-Scope:**
  - Update `.agents/skills/qa-auditor/SKILL.md` to distinguish **Inner-Loop Targeted Run (`< 2s`)** during `doing` from **Single Outer-Loop Gate** at `review` / `ready` (prohibiting redundant back-to-back full-suite runs when a master compliance/gate runner executes tests and coverage), document configurable step timeouts (`PLAY-093`), establish the **Coverage Ratchet** standard scoped to application code (excluding vendored UI primitives, configs, and generated types), and add an anti-bypass check in the Double Gate rejecting lowered thresholds or widened exclusions on application code without explicit PO approval.
  - Update `.agents/skills/principal-engineer/SKILL.md` to add **Inspect Setup First** in Section 9.2 (`Mandatory reuse before creation`) and codify Inner-Loop Targeted Run vs. Single Outer-Loop Gate in Section 13, Section 14 Phase 4, and the Pre-Handoff Checklist.
  - Update `.agents/stacks/testing/skills/testing-patterns/SKILL.md` with concrete runner patterns for Inner-Loop targeted execution vs. Single Outer-Loop Gate, Coverage Ratchet configuration (Vitest/Jest), and `Inspect Setup First` (`setupFiles` / `test-utils` reuse).
  - Synchronize `skills/` mirror via `npm run skills:sync` and add regression checks in `tests/validate-repo.test.mjs`.
- **Out-of-Scope:**
  - Any runtime changes to `scripts/gate-qa.mjs` or `scripts/lib/pyramid.mjs` (configurable step timeout is already covered by `PLAY-093`).

### Technical Blast Radius
- `.agents/skills/qa-auditor/SKILL.md`, `skills/qa-auditor/SKILL.md`
- `.agents/skills/principal-engineer/SKILL.md`, `skills/principal-engineer/SKILL.md`
- `.agents/stacks/testing/skills/testing-patterns/SKILL.md`, `skills/testing-patterns/SKILL.md`
- `tests/validate-repo.test.mjs`
- `backlog/tasks/PLAY-094 - Inner-loop targeted tests, single outer-loop gate, Coverage Ratchet e Inspect Setup First.md`
- `BACKLOG.md`
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria

<!-- AC:BEGIN -->
- [x] #1 `.agents/skills/qa-auditor/SKILL.md` and `.agents/skills/principal-engineer/SKILL.md` distinguish Inner-Loop Targeted Run (`< 2s` per targeted test file during `doing`) from Single Outer-Loop Gate (running the master compliance/gate runner once at `review`/`ready` without chaining redundant full-suite runs), preserving `checkPyramidParity()` and documenting configurable step timeouts from `PLAY-093`.
- [x] #2 `.agents/skills/qa-auditor/SKILL.md` (Step 2 and Double Gate) establishes the Coverage Ratchet standard: blocking thresholds for `lines`, `branches`, `functions`, and `statements` measured strictly on application code (excluding vendored UI primitives, configs, and auto-generated types), anchored just below the real measured baseline, and rejecting diffs that lower thresholds or widen exclusions on application code without explicit PO approval.
- [x] #3 `.agents/skills/principal-engineer/SKILL.md` (Section 9.2 Mandatory reuse before creation) adds the `Inspect Setup First` rule requiring agents to inspect global runner `setupFiles` and shared test utilities (`test-utils`) before authoring new test files to avoid re-declaring global polyfills, environment stubs, or provider wrappers.
- [x] #4 `.agents/stacks/testing/skills/testing-patterns/SKILL.md` codifies concrete runner patterns for Inner-Loop targeted runs vs. Single Outer-Loop Gate, Coverage Ratchet configuration (Vitest/Jest), and `Inspect Setup First` (`setupFiles` / `test-utils` reuse).
- [x] #5 `npm run skills:sync` produces 0 drift, `tests/validate-repo.test.mjs` enforces regression checks for `PLAY-094` without em/en-dashes or core-purity violations, and the single outer-loop gate (`node scripts/gate-qa.mjs PLAY-094`) exits with code 0.
<!-- AC:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Register `PLAY-094`, sync `BACKLOG.md`, and transition `draft -> doing` via `node scripts/gate-qa.mjs start PLAY-094`.
2. Update `.agents/skills/qa-auditor/SKILL.md` (Pyramid cost column, Step 2 Inner-Loop vs. Single Outer-Loop Gate + Coverage Ratchet, Anti-Hanging configurable timeout, and Double Gate anti-bypass rule).
3. Update `.agents/skills/principal-engineer/SKILL.md` (Section 9.2 Inspect Setup First, Section 13, Section 14 Phase 4, and Pre-Handoff Checklist).
4. Update `.agents/stacks/testing/skills/testing-patterns/SKILL.md` with concrete runner patterns for targeted vs. outer-loop execution, Coverage Ratchet, and Inspect Setup First.
5. Run `npm run skills:sync`, add regression tests in `tests/validate-repo.test.mjs`, verify inner-loop checks, submit to `review`, and dispatch a clean-context `qa-auditor` subagent for `node scripts/gate-qa.mjs PLAY-094`.
<!-- SECTION:PLAN:END -->
