---
id: PLAY-089
title: "Entidad propia de commit release(vX.Y.Z), Brief Go/No-Go con Rollback Plan y commit de release puro"
status: done
created_date: '2026-11-19'
updated_date: '2026-12-20'
labels:
  - "release-management"
  - "git-workflow"
  - "conventional-commits"
  - "go-no-go"
dependencies: []
priority: high
type: feature
releasedAt: "v3.0.0"
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
### Problem Statement
Releases currently rely on generic `chore(release): prepare vX.Y.Z` commits instead of having their own first-class `release` commit entity. In addition, the release protocol in `.agents/skills/release-management/SKILL.md` does not require a pre-cut Go / No-Go Brief declaring a Rollback Plan and explicit Point of No Return, nor does it mechanically/canonically prohibit mixing application code into the release commit (which prevents cleanly reverting features/fixes independently from version/changelog cuts).

### Bounded Scope & Decisions (Gate R1)
- **In-Scope:**
  - Promote `release` to a first-class Conventional Commit type in `scripts/validate-commit-msg.mjs` (`CONVENTIONAL_COMMIT_REGEX`, supporting `release(vX.Y.Z): ...` and `release: ...`) while retaining `chore(release): ...` compatibility.
  - Update `.agents/rules/git-workflow.md`, `.agents/skills/release-management/SKILL.md`, and `.agents/workflows/ship.md` (mirroring to `.claude/commands/ship.md` and `skills/release-management/SKILL.md` via `npm run skills:sync`) to:
    1. Mandate a **Pre-Cut Go / No-Go Brief** before Phase 4 with explicit **Rollback Plan** (frontend/package rollback and DB/local schema migration backward compatibility) and explicit **Point of No Return** prior to irreversible steps (destructive DDL, `npm publish`, or `git push origin main --tags`).
    2. Enforce the **Pure Release Commit** invariant (`release(vX.Y.Z): ...` commits contain only version bumps, release notes/changelogs, backlog reconciliation, and pure release SQL if applicable - zero application/business logic).
  - Add unit tests in `tests/validate-commit-msg.test.mjs`.
- **Out-of-Scope:**
  - Rejecting legacy `chore(release): ...` commits in existing repos or CI pipelines.

### Technical Blast Radius
- `scripts/validate-commit-msg.mjs`
- `.agents/skills/release-management/SKILL.md`, `skills/release-management/SKILL.md`
- `.agents/workflows/ship.md`, `.claude/commands/ship.md`
- `.agents/rules/git-workflow.md`
- `tests/validate-commit-msg.test.mjs`
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria

<!-- AC:BEGIN -->
- [x] #1 scripts/validate-commit-msg.mjs accepts release as a first-class Conventional Commit type (e.g. release(vX.Y.Z): ... and release: ...) while preserving backwards compatibility for chore(release): ... and maintaining English + anti-em-dash validation.
- [x] #2 .agents/skills/release-management/SKILL.md and .agents/workflows/ship.md (plus .claude/commands/ship.md mirror) require a Pre-Cut Go / No-Go Brief before Phase 4 declaring Rollback Plan (frontend/package + DB/local migration backward compatibility) and explicit Point of No Return prior to irreversible steps.
- [x] #3 .agents/skills/release-management/SKILL.md and .agents/rules/git-workflow.md enforce the Pure Release Commit invariant: release(vX.Y.Z) commits may touch only version manifests, release notes/changelogs, backlog reconciliation, and release SQL if applicable, strictly forbidding application logic changes.
- [x] #4 Unit tests in tests/validate-commit-msg.test.mjs cover release(vX.Y.Z) commit headers, npm run skills:sync produces 0 drift, and npm run check:all exits with code 0.
<!-- AC:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Add `release` to `CONVENTIONAL_COMMIT_REGEX` in `scripts/validate-commit-msg.mjs` and add tests in `tests/validate-commit-msg.test.mjs` for `release(v1.2.0): ...` and `release: ...` (valid & invalid language/em-dash cases).
2. Update `.agents/skills/release-management/SKILL.md` to add the Pre-Cut Go / No-Go Brief gate (Rollback Plan, migration compatibility, Point of No Return) and the Pure Release Commit invariant using `release(vX.Y.Z): ...`.
3. Align `.agents/rules/git-workflow.md`, `.agents/workflows/ship.md`, and `.claude/commands/ship.md` with the `release(vX.Y.Z)` convention and Go / No-Go Brief.
4. Run `npm run skills:sync` and `npm run check:all` to verify parity and passing tests.
<!-- SECTION:PLAN:END -->
