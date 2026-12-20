---
id: PLAY-087
title: "Paridad de version entre package.json, manifiestos y lockfile de sincronizacion"
status: done
created_date: '2026-11-19'
updated_date: '2026-12-20'
labels:
  - "sync"
  - "manifest"
  - "lockfile"
  - "validate-repo"
dependencies: []
priority: high
type: bug
claimed_by: "antigravity:38694881-ab80-46fd-b00d-76f31f81922b"
releasedAt: "v3.0.0"
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
### Problem Statement
When `@gripm/playbook@2.11.0` was released (commit `2f016b1`), `package.json` and `CHANGELOG.md` were bumped to `2.11.0` while `.playbook-manifest.json` remained at `"2.10.0"`. Because `writeLockFile()` in `scripts/lib/sync-classifier.mjs` persists `manifest.version`, consumer projects executing `sync` recorded `"version": "2.10.0"` in `.gripm/playbook-lock.json` despite running `@gripm/playbook@2.11.0`.

### Bounded Scope & Decisions (Gate R1)
- **In-Scope:**
  - Extend `checkManifest()` in `scripts/validate-repo.mjs` to enforce exact `version` equality between `package.json`, `.playbook-manifest.json`, and `.claude-plugin/plugin.json` (complementing existing `plugin.json` vs `marketplace.json` parity in `scripts/lib/commands-plugin.mjs`).
  - Ensure `scripts/sync-playbook.mjs` / `scripts/lib/sync-classifier.mjs` (`writeLockFile`) resolves and records the bundled `package.json` version as a fallback or consistency source when syncing from a local npm package bundle (`packageBundleRoot` / `localSourceDir`).
  - Add regression tests in `tests/validate-repo.test.mjs` and `tests/sync.test.mjs`.
- **Out-of-Scope:**
  - Automating `CHANGELOG.md` edits or modifying `npm version` lifecycle hooks.

### Technical Blast Radius
- `scripts/validate-repo.mjs` (`checkManifest`)
- `scripts/sync-playbook.mjs`, `scripts/lib/sync-classifier.mjs` (`writeLockFile`)
- `tests/validate-repo.test.mjs`, `tests/sync.test.mjs`
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria

<!-- AC:BEGIN -->
- [x] #1 scripts/validate-repo.mjs checkManifest() verifies exact version equality across package.json, .playbook-manifest.json, and .claude-plugin/plugin.json, failing with exit code 1 on mismatch.
- [x] #2 writeLockFile() in scripts/lib/sync-classifier.mjs and runPlaybookSync() in scripts/sync-playbook.mjs guarantee .gripm/playbook-lock.json records the active package version when syncing from a local package bundle or manifest.
- [x] #3 Unit tests in tests/validate-repo.test.mjs and tests/sync.test.mjs verify version drift detection and lockfile version accuracy.
- [x] #4 npm run check:all exits with code 0.
<!-- AC:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Inspect `scripts/validate-repo.mjs` (`checkManifest`) and add strict version parity assertions comparing `package.json` (`version`) against `.playbook-manifest.json` (`version`) and `.claude-plugin/plugin.json` (`version`).
2. Inspect `scripts/sync-playbook.mjs` and `scripts/lib/sync-classifier.mjs` (`writeLockFile`) to fall back to the local package bundle's `package.json` version if `manifest.version` is absent.
3. Add unit tests covering manifest/package version mismatch failure in `tests/validate-repo.test.mjs` and lockfile version resolution in `tests/sync.test.mjs`.
4. Run `npm run check:all` and confirm exit code 0.
<!-- SECTION:PLAN:END -->
