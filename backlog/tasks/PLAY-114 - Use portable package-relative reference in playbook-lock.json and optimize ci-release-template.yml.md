---
id: PLAY-114
title: "Use portable package/relative reference in playbook-lock.json and optimize ci-release-template.yml"
status: done
releasedAt: "v3.2.0"
claimed_by: "antigravity:35bf2ca6-601a-4b85-9298-23f9fac351c5"
created_date: '2026-12-24'
updated_date: '2026-12-25'
labels:
  - "packaging"
  - "portability"
  - "ci"
  - "bugfix"
dependencies: []
priority: high
type: bug
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
### Problem Statement
Production dogfooding feedback revealed two packaging/portability defects in `@gripm/playbook`:
1. `.gripm/playbook-lock.json` writes a machine-specific absolute path (e.g. `/home/<user>/...`) in the `"playbook"` field instead of a portable package name (`@gripm/playbook`) or relative path, breaking reproducibility across developer machines and CI.
2. `templates/ci-release-template.yml` should be audited to ensure it does not encourage redundant multi-build steps or omit dependency/Playwright caching when applicable.

### Bounded Scope
- Update lockfile writer in `scripts/sync-playbook.mjs` / `scripts/lib/` to emit `"@gripm/playbook"` (or normalized relative path when running from a local path) instead of an OS-specific absolute filesystem path.
- Review and streamline `templates/ci-release-template.yml` to avoid duplicate build passes and document optional Playwright browser cache cleanly.
- Add headless unit test asserting zero absolute home/drive paths in generated `.gripm/playbook-lock.json`.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria

<!-- AC:BEGIN -->
- [x] #1 `playbook sync` writes a portable identifier (`@gripm/playbook` or normalized relative path) in `.gripm/playbook-lock.json` and never persists machine-specific absolute paths (`/home/...`, `/Users/...`, `C:\...`).
- [x] #2 `templates/ci-release-template.yml` avoids redundant build passes and includes clean caching guidance.
- [x] #3 Headless test in `tests/` verifies lockfile portability across runs and `npm run check:all` passes with exit code 0.
<!-- AC:END -->
