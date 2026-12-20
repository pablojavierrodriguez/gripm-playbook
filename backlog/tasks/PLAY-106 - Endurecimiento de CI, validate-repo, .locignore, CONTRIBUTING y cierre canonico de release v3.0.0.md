---
id: PLAY-106
title: "Endurecimiento de CI, validate-repo, .locignore, CONTRIBUTING y cierre canonico de release v3.0.0"
status: done
created_date: '2026-12-02'
updated_date: '2026-12-20'
labels:
  - "ci"
  - "docs"
  - "validation"
  - "release"
dependencies:
  - "PLAY-089"
priority: medium
type: chore
milestone: "v3.0.0"
claimed_by: "antigravity:pe-play-106"
releasedAt: "v3.0.0"
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
### Problem Statement
1. **Obsolete `.locignore` exemption:** `.locignore` still excludes `scripts/audit-ux-code.cjs` as a monolithic legacy file even though it was modularized to 482 LOC in `v2.9.0`.
2. **Missing `FALLBACK_STACKS` parity check:** `scripts/validate-repo.mjs` validates `FALLBACK_CORE_FILES` parity against `.playbook-manifest.json`, but not `FALLBACK_STACKS`.
3. **CI gaps:** `.github/workflows/ci.yml` does not run `npm run check:loc:strict` or `npm run audit:repo:strict` in `quality`, and extracts release notes via inline `node -e` instead of `scripts/extract-release-notes.mjs`.
4. **Outdated `CONTRIBUTING.md` and `docs/ROADMAP.md`:** `CONTRIBUTING.md` still references "Agentic Team Playbook", locates `FALLBACK_STACKS` in `scripts/sync-playbook.mjs`, omits `check:loc` from `check:all`, has a typo on line 122, and omits v3.0.0 validation invariants and ADRs. `docs/ROADMAP.md` does not reflect the full `v3.0.0` Wave 1 scope (`PLAY-087..106`).

### Bounded Scope
- Remove `scripts/audit-ux-code.cjs` from `.locignore`.
- Add `FALLBACK_STACKS` parity validation to `scripts/validate-repo.mjs` (+ test in `tests/validate-repo.test.mjs`).
- Harden `.github/workflows/ci.yml` (`check:loc:strict`, `audit:repo:strict`, and `node scripts/extract-release-notes.mjs`).
- Update `CONTRIBUTING.md`, `docs/ROADMAP.md`, `CHANGELOG.md`, and `BACKLOG.md` (no git commit/push without explicit PO authorization).
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria

<!-- AC:BEGIN -->
- [x] #1 `.locignore` no longer excludes `scripts/audit-ux-code.cjs`, and `npm run check:loc:strict` exits 0.
- [x] #2 `scripts/validate-repo.mjs` enforces `FALLBACK_STACKS` parity against `.playbook-manifest.json -> stacks` with a regression test in `tests/validate-repo.test.mjs`.
- [x] #3 `.github/workflows/ci.yml` runs `npm run check:loc:strict` and `npm run audit:repo:strict` in `quality`, and uses `node scripts/extract-release-notes.mjs` in `publish`.
- [x] #4 `CONTRIBUTING.md`, `docs/ROADMAP.md`, `CHANGELOG.md`, and `BACKLOG.md` are updated to reflect `v3.0.0`, `docs/adr/README.md`, and `PLAY-101..106` with zero em/en-dashes.
- [x] #5 Full Verification Pyramid (`npm run check:all`, `npm run plugin:sync -- --check`, `npm run gate:review`, `npm run check:loc:strict`, `npm run audit:repo:strict`, `npm pack --dry-run`) exits 0.
<!-- AC:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Clean `.locignore` and add `FALLBACK_STACKS` parity check in `scripts/validate-repo.mjs` + test.
2. Harden `.github/workflows/ci.yml`.
3. Update `CONTRIBUTING.md`, `docs/ROADMAP.md`, `CHANGELOG.md`, and sync `BACKLOG.md`.
4. Run full Verification Pyramid and hand off to clean-context `qa-auditor` for certification.
<!-- SECTION:PLAN:END -->
