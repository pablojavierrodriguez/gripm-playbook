---
id: PLAY-102
title: "Corregir falsos verdes en gate diff --base, check-loc sobre archivos, actor --by= y rutas con espacios"
status: done
created_date: '2026-12-02'
updated_date: '2026-12-20'
labels:
  - "gates"
  - "anti-slop"
  - "check-loc"
  - "qa"
dependencies:
  - "PLAY-075"
priority: high
type: bug
milestone: "v3.0.0"
claimed_by: "antigravity:pe-play-102"
releasedAt: "v3.0.0"
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
### Problem Statement
1. **False green on `gate --diff --base <ref>` / `verify --base <ref>`:** `scripts/lib/diff-verify.mjs` calls `checkStructuralHealth()` without passing `baseRef`, and `scripts/lib/anti-slop.mjs` hardcodes `HEAD`. Committed branch regressions (>= 1000 LOC files or newly added `@ts-ignore` / `eslint-disable`) pass with exit code 0 misclassified as pre-existing.
2. **File paths with spaces truncated in `inspectDiffText`:** `scripts/lib/anti-slop.mjs` uses `line.split(' ')[3]` on `diff --git` headers, corrupting paths containing spaces.
3. **`check-loc.mjs` silently scans 0 files on single-file targets:** Passing `--src <file>` or positional `<file>` passes `{ path: targetPath }` instead of `options.src`, causing `walk()` to swallow `ENOTDIR` and report `0 source files` (exit 0).
4. **`--by=<actor>` / `--as=<actor>` ignored by `resolveActor`:** `scripts/gate-qa.mjs` checks `startsWith('--by=')`, but `scripts/lib/task-inspection.mjs` only parses space-separated `--by <actor>`.

### Bounded Scope
- Propagate `baseRef` from `diff-verify.mjs` into `checkStructuralHealth()` in `scripts/lib/anti-slop.mjs` and support spaces in diff paths.
- Fix single-file and `--src` handling in `scripts/check-loc.mjs`.
- Support `--by=<actor>` and `--as=<actor>` in `scripts/lib/task-inspection.mjs`.
- Update CLI help text and `.agents/skills/qa-auditor/SKILL.md` (+ `skills/qa-auditor/SKILL.md`).
- Add regression tests in `tests/gate-qa.test.mjs`, `tests/structural-health-delta.test.mjs`, and `tests/check-loc.test.mjs`.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria

<!-- AC:BEGIN -->
- [x] #1 `diff-verify.mjs` passes `baseRef` to `checkStructuralHealth()`, and `anti-slop.mjs` computes changed files, added lines, and baseline line counts against `baseRef` when provided (failing exit 1 on committed >= 1000 LOC files or newly introduced suppressions vs `--base`).
- [x] #2 `inspectDiffText()` in `scripts/lib/anti-slop.mjs` accurately extracts file paths containing spaces.
- [x] #3 `scripts/check-loc.mjs` properly scans a single file when passed via `--src <file>`, `--path <file>`, or positional `<file>` (reporting `scanned: 1` and enforcing thresholds instead of returning 0 files).
- [x] #4 `resolveActor()` in `scripts/lib/task-inspection.mjs` parses `--by=<actor>` and `--as=<actor>` in addition to `--by <actor>` and `--as <actor>`.
- [x] #5 CLI help text (`check-loc.mjs`, `gate-qa.mjs`) and `.agents/skills/qa-auditor/SKILL.md` (+ mirror `skills/qa-auditor/SKILL.md`) document these behaviors accurately, and targeted tests (`tests/gate-qa.test.mjs`, `tests/structural-health-delta.test.mjs`, `tests/check-loc.test.mjs`) pass with exit 0.
<!-- AC:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Update `scripts/lib/anti-slop.mjs` and `scripts/lib/diff-verify.mjs` to propagate `baseRef` and parse diff paths with spaces cleanly.
2. Fix `--src` and single-file target scanning in `scripts/check-loc.mjs`.
3. Add `--by=` and `--as=` support in `scripts/lib/task-inspection.mjs`.
4. Update CLI usage docs and `qa-auditor/SKILL.md` (+ `skills/qa-auditor/SKILL.md`).
5. Add regression tests in `tests/gate-qa.test.mjs`, `tests/structural-health-delta.test.mjs`, and `tests/check-loc.test.mjs`.
<!-- SECTION:PLAN:END -->
