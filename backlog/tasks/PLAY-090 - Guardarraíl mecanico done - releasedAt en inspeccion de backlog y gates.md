---
id: PLAY-090
title: "Guardarraíl mecanico done <-> releasedAt en inspeccion de backlog y gates"
status: done
created_date: '2026-11-19'
updated_date: '2026-12-20'
labels:
  - "gate-qa"
  - "backlog-integrity"
  - "state-machine"
  - "release-management"
dependencies: []
priority: high
type: feature
releasedAt: "v3.0.0"
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
### Problem Statement
`STATE_MACHINE.md` and `release-management` prohibit marking tasks `done` without an actual production release (`releasedAt`), yet `inspectTask()` in `scripts/lib/task-inspection.mjs`, `scripts/gate-review-items.mjs`, and `scripts/lib/diff-verify.mjs` do not mechanically enforce `done` <-> `releasedAt` consistency. As a result, agents can manually edit task frontmatter to `status: done` and skip `ready` and formal release reconciliation.

### Bounded Scope & Decisions (Gate R1)
- **In-Scope:**
  - Support reading both `releasedAt` (`releasedat` in flat lowercased frontmatter) and `released_at` as valid release tags.
  - Add scoped bidirectional validation in `scripts/lib/task-inspection.mjs`, `scripts/gate-review-items.mjs` (`npx playbook review`), and `scripts/lib/diff-verify.mjs` (`npx playbook verify` / `gate --diff` when `backlog/tasks/` exists):
    1. **Blocking (exit 1):** Any task in an **active sprint** (`loadActiveSprintIds`) or **added/modified in the current git diff** with `status: done` and missing/empty `releasedAt` (`released_at`).
    2. **Blocking (exit 1):** Any task with `status !== 'done'` that declares `releasedAt` (`released_at`).
    3. **Advisory warning (blocking with `--strict`):** Pre-existing historical `done` tasks outside active sprints and untouched in the current diff that lack `releasedAt` (aligned with `PLAY-073` scoped backlog integrity so older backlogs using `milestone:` / `release:` do not fail retroactively).
  - Add unit tests in `tests/gate-qa.test.mjs`.
- **Out-of-Scope:**
  - Retroactively editing historical `done` task files in `@gripm/playbook` or consumer repositories.

### Technical Blast Radius
- `scripts/lib/task-inspection.mjs`
- `scripts/gate-review-items.mjs`
- `scripts/lib/diff-verify.mjs`
- `tests/gate-qa.test.mjs`
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria

<!-- AC:BEGIN -->
- [x] #1 inspectTask() in scripts/lib/task-inspection.mjs checks bidirectional done <-> releasedAt/released_at consistency when validating backlog items (flagging non-done tasks with releasedAt as errors, and done tasks without releasedAt according to scope/strictness).
- [x] #2 scripts/gate-review-items.mjs and scripts/lib/diff-verify.mjs (playbook review / verify / gate --diff) block with exit code 1 when any task in an active sprint or added/modified in the current git diff has status done without releasedAt/released_at, or has releasedAt while status is not done.
- [x] #3 Historical done tasks outside active sprints and untouched by the current git diff that lack releasedAt emit non-blocking warnings by default (and fail only under --strict), preserving compatibility with legacy backlogs.
- [x] #4 Unit tests in tests/gate-qa.test.mjs cover active-sprint blocking, git-diff blocking, inverse non-done with releasedAt, and historical warning tolerance, and npm run check:all exits with code 0.
<!-- AC:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Add a reusable helper in `scripts/lib/task-inspection.mjs` (`checkDoneReleaseConsistency` / `inspectBacklogReleaseIntegrity`) supporting `releasedAt` / `released_at`, active sprint scoping (`loadActiveSprintIds`), git-diff changed task paths, and `--strict` mode.
2. Wire the check into `inspectTask()` (for `status !== 'done'` with `releasedAt` and active/strict cases), `scripts/gate-review-items.mjs` (scanning `backlog/tasks/*.md` beyond `review` items), and `scripts/lib/diff-verify.mjs` (checking modified/added `backlog/tasks/*.md` in `diffCtx.changedFiles`).
3. Add unit tests in `tests/gate-qa.test.mjs` covering active sprint `done` without `releasedAt`, diff-modified `done` without `releasedAt`, `ready`/`doing` with `releasedAt`, and historical non-blocking tolerance.
4. Run `npm run check:all` and confirm exit code 0.
<!-- SECTION:PLAN:END -->
