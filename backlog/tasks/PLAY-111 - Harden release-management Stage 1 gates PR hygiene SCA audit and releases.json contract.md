---
id: PLAY-111
title: "Harden release-management Stage 1 gates: PR hygiene, SCA audit, and releases.json two-stage status contract"
status: done
releasedAt: "v3.2.0"
claimed_by: "antigravity:0edb4890-3232-4bd3-ab9e-1c64c2bddd5e"
created_date: '2026-12-24'
updated_date: '2026-12-25'
labels:
  - "release-management"
  - "skill"
  - "dx"
dependencies: []
priority: high
type: enhancement
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Post-mortem of `@gripm/board` `v1.13.0` and `v1.14.0` surfaced three recurring Stage 1 release failures: cutting releases before remote CI (Windows/CodeQL) was green on `dev -> main`, omitting local `npm audit --audit-level=critical` before cutting, and setting `backlog/releases.json` `"status": "released"` prematurely in Stage 1 instead of `"unreleased"` -> `"released"` in Stage 2.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria

<!-- AC:BEGIN -->
- [x] #1 `release-management/SKILL.md` Stage 1 §1 mandates `gh pr list --state open` hygiene and confirming remote CI is green on `dev -> main` before creating `release(vX.Y.Z)`.
- [x] #2 `release-management/SKILL.md` Stage 1 §2 includes `npm audit --audit-level=critical` (or `npm run audit:deps`) in the local Pre-Deploy Verification Pyramid.
- [x] #3 `release-management/SKILL.md` Stage 1 §3 explicitly documents the `backlog/releases.json` two-stage status contract (`"unreleased"` in Stage 1 -> `"released"` in Stage 2).
<!-- AC:END -->
