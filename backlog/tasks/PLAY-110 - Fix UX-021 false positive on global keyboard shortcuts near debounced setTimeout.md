---
id: PLAY-110
title: "Fix UX-021 false positive on global keyboard shortcuts near debounced setTimeout"
status: ready
created_date: '2026-12-21'
updated_date: '2026-12-21'
labels:
  - bug
  - audit-ux
  - rules
dependencies: []
priority: medium
type: bug
claimed_by: "antigravity:0edb4890-3232-4bd3-ab9e-1c64c2bddd5e"
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
### Bug Summary
When upgrading `@gripm/board` to `@gripm/playbook@3.1.0`, `audit-ux-code.cjs` (`rules v2`) flags a false positive `UX-021` warning on `src/components/FilterBar.tsx:367`:
```
[UX-021] [canonical] src/components/FilterBar.tsx:367
Global idle/inactivity listener misses mobile touchstart/scroll events.
```
`FilterBar.tsx` does **not** implement an idle or inactivity timer. It has two unrelated `useEffect` hooks near each other:
1. A 150ms debounced search effect (`setTimeout` / `clearTimeout`, lines 375-382).
2. A global keyboard shortcut listener (`window.addEventListener('keydown', ...)` for `Cmd+K` / `Ctrl+K` / `/` to focus the search input, lines 385+).

### Root Cause
In `scripts/ux-rules.json` (lines 480-520), rule `UX-021` matches any file where:
- `lineRegex` matches `(window|document).addEventListener('keydown'|'pointerdown'|'mousedown'|'mousemove', ...)`, AND
- `nearby` matches **any** single token from `["setTimeout", "clearTimeout", "resetTimer", "idle", "Idle", "inactivity", "Inactivity", "autoLock", "AutoLock", "lastActivity"]`, AND
- `unlessNearby` does not contain `'touchstart'` or `'scroll'`.

Because bare `setTimeout` / `clearTimeout` are in `nearby` with equal weight to `idle`/`inactivity`/`resetTimer`, any React component that has a debounced input or toast timeout within the nearby window of a global `keydown` shortcut (`Cmd+K`, `Escape`, arrow navigation) is misclassified as a mobile-unfriendly idle/inactivity listener.

### Reproduction Steps
1. Run `node scripts/audit-ux-code.cjs --profile all` against `@gripm/board` (`src/components/FilterBar.tsx`) or any component containing a debounced `setTimeout`/`clearTimeout` `useEffect` followed by a `window.addEventListener('keydown', ...)` shortcut handler.
2. Observe `UX-021` reported on the `keydown` shortcut despite zero idle/inactivity semantics.

### Expected Fix
- Tighten `UX-021` in `scripts/ux-rules.json` (and/or its matcher in `scripts/audit-ux-code.cjs` if needed) so it still catches genuine global idle/inactivity/auto-lock timers (e.g., `idle`/`inactivity`/`autoLock`/`lastActivity`/`resetTimer` semantics, or multi-event pointer/mouse/keyboard activity arrays resetting a timer) without false-positiving on standalone global keyboard shortcuts (`keydown` checking `metaKey`/`ctrlKey`/`key`) near an unrelated `setTimeout` debounce.
- Add unit tests in `tests/audit-ux.test.mjs` covering:
  - True positive: genuine idle/inactivity timer with `pointerdown`/`mousemove`/`keydown` + `resetTimer`/`idle`/`inactivity` without `touchstart`/`scroll` still triggers `UX-021`.
  - True negative: component with debounced `setTimeout`/`clearTimeout` + `window.addEventListener('keydown', ...)` shortcut (`Cmd+K` / `Escape`) does NOT trigger `UX-021`.
- Once released in `@gripm/playbook`, remove the baselined false positive entry from `@gripm/board`'s `.gripm/audit-ux-baseline.json`.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 `UX-021` no longer fires on components combining an unrelated `setTimeout`/`clearTimeout` debounce with a global `keydown` shortcut (`Cmd+K`, `Ctrl+K`, `Escape`, `/`), including `@gripm/board`'s `src/components/FilterBar.tsx`.
- [x] #2 `UX-021` continues to catch genuine global idle/inactivity/auto-lock timers missing `touchstart` and `scroll` listeners.
- [x] #3 Regression tests added in `tests/` for both the true positive (idle timer) and the false positive (`FilterBar`-style debounce + shortcut) cases.
- [x] #4 Full `npm test`, `npm run validate`, and `npm run audit:repo:strict` pass with 0 errors.
<!-- AC:END -->
