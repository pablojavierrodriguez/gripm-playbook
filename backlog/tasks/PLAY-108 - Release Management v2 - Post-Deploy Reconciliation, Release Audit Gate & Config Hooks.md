---
id: PLAY-108
title: "Release Management v2 - Post-Deploy Reconciliation, Release Audit Gate & Config Hooks"
status: done
releasedAt: "v3.1.0"
created_date: '2026-12-20'
updated_date: '2026-12-20'
labels:
  - release-management
  - cli
  - governance
dependencies: []
priority: high
type: feature
claimed_by: "antigravity:c2b67bca-ef9e-4109-8466-6fccdbe00d1e"
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
### Problem Statement
Real-world adoption of `@gripm/playbook` v3.0.0 (including dogfooding in `gripm-playbook` itself, where 29 tasks shipped in `v3.0.0` remained in `status: ready`) exposed six friction points in `release-management`:
1. Unresolved tension between `Pure Release Commit Invariant` and `Anti-State-Lie`: Phase 4 listed backlog reconciliation inside `release(vX.Y.Z)`, while Phase 6 prohibited marking `done` before physical deploy, leaving reconciliation as an orphaned post-deploy action with no canonical commit.
2. No mechanical post-deploy audit (`playbook release audit`) to verify `Production ⊆ done`, `Anti-State-Lie` (`done` requires `releasedAt`), version parity (`package.json` vs latest tag vs release notes), and editorial hygiene.
3. Multiple release notes files treated as equivalent without declaring a project-chosen Single Source of Truth.
4. Hardcoded repository paths and commands (`backlog/releases.json`, `npm run backlog:sync`, `scripts/extract-release-notes.mjs`) instead of `.gripm/config.json` `release` hooks with graceful auto-detection.
5. Vague GitHub Release instructions without concrete Local (`gh`) and CI adapters or stdout piping (`--stdout`, `--title-only`, `--check`) to avoid temporary files.
6. Six coupled phases obscuring the physical Pre-Deploy vs Post-Deploy boundary.

### Bounded Scope
- Add `scripts/lib/release-config.mjs` to load optional `.gripm/config.json` `release` hooks, resolve the canonical `notesSource` (single file or per-version `docs/releases/vX.Y.Z.md`), and validate editorial hygiene (Anti-Em-Dash and internal tracking IDs).
- Add `scripts/release-audit.mjs` wired to `playbook release audit` (`--repo`, `--tag`, `--base`, `--source`, `--strict`, `--json`) checking `REL-001` (version parity), `REL-002` (`done` without `releasedAt`), `REL-003` (`Production ⊆ done` drift via exact commit ID matching + timestamp warning), `REL-004` (em/en-dash), and `REL-005`/`REL-006` (internal IDs).
- Enhance `scripts/extract-release-notes.mjs` with `.gripm/config.json` `release.notesSource` support, per-version directory/file resolution, `--repo`, `--stdout`, `--title-only`, and `--check`.
- Wire `playbook release audit` and `playbook release extract` in `scripts/lib/cli-router.mjs`, update `.playbook-manifest.json`, `scripts/sync-playbook.mjs` (`FALLBACK_CORE_FILES`), and `package.json`.
- Refactor `.agents/skills/release-management/SKILL.md` into a two-stage Pre-Deploy / Post-Deploy operational flow with canonical post-deploy reconciliation commit (`docs(backlog): reconcile vX.Y.Z`), Single Source of Truth guidance, `.gripm/config.json` hooks, and concrete Local/CI GitHub Release adapters; sync `skills/` mirror and Antigravity plugin.
- Add unit and integration tests covering `release-audit` and enhanced `extract-release-notes`.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria

<!-- AC:BEGIN -->
- [x] #1 `scripts/lib/release-config.mjs` loads optional `.gripm/config.json` `release` settings (`notesSource`, `syncCommand`, `backlogSyncCommand`, `reconcileCommand`, `baseBranch`, `internalIdPattern`), resolves single-file and per-version (`docs/releases/vX.Y.Z.md`) sources with graceful auto-detection, and provides editorial hygiene validation.
- [x] #2 `scripts/release-audit.mjs` is wired as `playbook release audit` (and `release-audit` bin) supporting `--repo`, `--tag`, `--base`, `--source`, `--strict`, and `--json`, checking `REL-001` (version parity), `REL-002` (`done` without `releasedAt`), `REL-003` (`ready` tasks referenced in tagged commits on `main` as ERROR and older `ready` tasks as WARN / `--strict` ERROR), `REL-004` (em/en-dash), and `REL-005`/`REL-006` (internal tracking IDs).
- [x] #3 `scripts/extract-release-notes.mjs` honors `.gripm/config.json` `release.notesSource` and per-version release files, and supports `--repo`, `--stdout`, `--title-only`, and `--check` without leaving temporary files on disk when streaming to stdout.
- [x] #4 `.agents/skills/release-management/SKILL.md` is refactored into a clear two-stage Pre-Deploy (`dev -> main`) and Post-Deploy (after confirming production) flow with canonical post-deploy reconciliation commit (`docs(backlog): reconcile vX.Y.Z`), Single Source of Truth declaration, `.gripm/config.json` `release` hooks with auto-detection, and concrete Local (`gh`) + CI GitHub Release adapters; root `skills/` mirror and `.playbook-manifest.json` / `FALLBACK_CORE_FILES` are 100% synced.
- [x] #5 Unit and integration tests in `tests/release-audit.test.mjs` and `tests/extract-release-notes.test.mjs` pass, `node scripts/release-audit.mjs` exits 0 on `gripm-playbook`, and `npm run check:all` exits 0 with zero em/en-dash violations.
<!-- AC:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Create `scripts/lib/release-config.mjs` for `.gripm/config.json` `release` config loading, source auto-detection (including per-version `docs/releases/vX.Y.Z.md`), and editorial checks.
2. Create `scripts/release-audit.mjs` implementing `auditRelease` and CLI (`REL-001`..`REL-006`), and wire `playbook release audit` / `playbook release extract` in `scripts/lib/cli-router.mjs`.
3. Enhance `scripts/extract-release-notes.mjs` with config-driven source resolution, per-version file support, `--repo`, `--stdout`, `--title-only`, and `--check`.
4. Update `.playbook-manifest.json`, `scripts/sync-playbook.mjs` (`FALLBACK_CORE_FILES`), and `package.json` (`bin`, `exports`, `scripts`).
5. Refactor `.agents/skills/release-management/SKILL.md` and run `npm run skills:sync` and `npm run plugin:sync`.
6. Write comprehensive tests in `tests/release-audit.test.mjs` and extend `tests/extract-release-notes.test.mjs`, then run the Verification Pyramid and clean-context QA subagent certification.
<!-- SECTION:PLAN:END -->
