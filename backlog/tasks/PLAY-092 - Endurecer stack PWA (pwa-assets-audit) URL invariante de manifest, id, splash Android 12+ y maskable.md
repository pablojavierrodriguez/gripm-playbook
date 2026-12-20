---
id: PLAY-092
title: "Endurecer stack PWA (pwa-assets-audit): URL invariante de manifest, id, splash Android 12+ y maskable"
status: done
created_date: '2026-11-19'
updated_date: '2026-12-20'
labels:
  - "pwa"
  - "manifest"
  - "android"
  - "stacks"
dependencies: []
priority: medium
type: feature
releasedAt: "v3.0.0"
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
### Problem Statement
`.agents/stacks/pwa/skills/pwa-assets-audit/SKILL.md` and `scripts/validate-manifest.mjs` currently perform only basic JSON/file existence checks and omit real-world Android WebAPK and Android 12+ splash-screen requirements: cache-busted manifest URLs (`?v=hash`) or missing `"id": "/"` break Android WebAPK updates, inconsistent `maskable` icon scale factors cause icon cropping/zoom jumps, transparent or mismatched `maskable` icon backgrounds break Android 12+ splash screens, and icon changes require circular-mask visual inspection before committing.

### Bounded Scope & Decisions (Gate R1)
- **In-Scope:**
  - Update `.agents/stacks/pwa/skills/pwa-assets-audit/SKILL.md` (standardized in English matching v3.0.0 stack skills, synced to `skills/pwa-assets-audit/SKILL.md`) with explicit rules and checklist for:
    1. Invariant `manifest.webmanifest` URL (zero `?v=hash` query strings) + explicit `"id": "/"` so Android WebAPK updates preserve identity.
    2. Single uniform scale factor across `maskable` icon sizes within the 80% safe zone.
    3. Opaque solid background matching `background_color` for Android 12+ splash screens.
    4. Mandatory visual PNG inspection under a circular mask (DevTools Application -> Manifest maskable preview) before committing.
  - Extend `.agents/stacks/pwa/skills/pwa-assets-audit/scripts/validate-manifest.mjs` (keeping zero external dependencies) to check:
    - Manifest `"id"` (warning if missing, error if it contains `?` or `#`).
    - `background_color` (error/warning when missing on `standalone`/`fullscreen`/`minimal-ui`) and `theme_color` warning.
    - HTML entrypoints (`index.html`, `public/index.html` when present) for `<link rel="manifest" href="...">` containing `?` query strings (error when non-invariant).
  - Expand `tests/validate-manifest.test.mjs` and run `npm run skills:sync`.
- **Out-of-Scope:**
  - Adding native binary image decoders (`sharp`, `canvas`) to parse PNG pixel buffers inside `validate-manifest.mjs`.

### Technical Blast Radius
- `.agents/stacks/pwa/skills/pwa-assets-audit/SKILL.md`, `skills/pwa-assets-audit/SKILL.md`
- `.agents/stacks/pwa/skills/pwa-assets-audit/scripts/validate-manifest.mjs`
- `tests/validate-manifest.test.mjs`
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria

<!-- AC:BEGIN -->
- [x] #1 .agents/stacks/pwa/skills/pwa-assets-audit/SKILL.md (and skills/pwa-assets-audit/SKILL.md mirror) documents invariant manifest.webmanifest URLs, explicit id "/", uniform scale factor across maskable icons, opaque solid background matching background_color for Android 12+ splash, and mandatory circular-mask PNG visual inspection before commit.
- [x] #2 validate-manifest.mjs validates stable manifest id (warning if missing, error if containing query string or hash), background_color presence for standalone/fullscreen/minimal-ui displays, and HTML entrypoint <link rel="manifest"> URLs rejecting cache-busting query params (?v=hash).
- [x] #3 Unit tests in tests/validate-manifest.test.mjs verify stable id, invariant manifest link URL detection, background_color checks, and maskable icon consistency.
- [x] #4 npm run skills:sync produces 0 drift and npm run check:all exits with code 0.
<!-- AC:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Update `.agents/stacks/pwa/skills/pwa-assets-audit/SKILL.md` in English with the 4 explicit PWA asset/manifest standards and circular-mask visual inspection checklist.
2. Extend `validateManifest()` in `.agents/stacks/pwa/skills/pwa-assets-audit/scripts/validate-manifest.mjs` to check `id`, `background_color`, `theme_color`, and `<link rel="manifest">` query strings in `index.html` / `public/index.html`.
3. Update and expand `tests/validate-manifest.test.mjs` to cover all new validations while keeping existing valid manifest fixtures passing (adjusting existing fixtures if warnings/errors apply).
4. Run `npm run skills:sync` and `npm run check:all` and confirm exit code 0.
<!-- SECTION:PLAN:END -->
