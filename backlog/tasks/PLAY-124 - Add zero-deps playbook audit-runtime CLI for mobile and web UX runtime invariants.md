---
id: PLAY-124
title: "Add zero-deps playbook audit-runtime CLI for mobile and web UX runtime invariants"
status: draft
created_date: '2026-12-30'
updated_date: '2026-12-30'
labels:
  - "cli"
  - "ux"
  - "audit"
  - "runtime"
  - "mobile"
dependencies: []
priority: medium
type: feature
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
### Problem Statement
Static UX auditing (`playbook audit`) cannot detect layout-engine bugs that only manifest after browser rendering: horizontal overflow or orphaned wraps at narrow Android widths (`360x800`), clipped text or wrapped compact buttons in longer locales (e.g. Spanish), touch target regressions (`< 24px` WCAG / `< 44px` HIG), adjacent button spacing (`< 8dp` Material Design 3), occluding overlays (`elementFromPoint`), or real contrast failures over translucent backgrounds (`bg-canvas/85`) in Dark and Light modes.

### Bounded Scope & PO Decisions (Gate R1)
- **Zero-Deps & Node 18+ Compatible:** Add `playbook audit-runtime` (and bin `audit-runtime` + `exports["./audit-runtime"]`) using Chrome DevTools Protocol (CDP) over native `WebSocket` (Node 22+) with a zero-dependency RFC 6455 `node:net` fallback for Node 18/20. Auto-discover local Chrome/Chromium/Playwright binaries with clear diagnostics when no browser is available.
- **Zero-Friction & Opt-In Philosophy:** Never add dependencies, never modify default `playbook init` output, and never fail backend/CLI/non-UI repos. In `playbook gate`, run automatically only when `.uxruntime.json` is present in the project (graceful skip if no browser is installed unless `--strict`).
- **CLI & Matrix:** Support `--url <url>` or local server lifecycle (`--cmd`, `--port` with readiness wait and guaranteed teardown), `--strict`, `--ratchet`, `--update-baseline`, `--format human|json`, and `--screenshots <dir>`. Default viewport matrix: `360x800`, `375x812`, `1280x800`, plus optional theme (`dark`, `light`) and locale/route variants via `.uxruntime.json` or flags.
- **Universal Invariants (Default On):**
  - Touch & occlusion (reusing `scripts/lib/physical-hit-test.mjs` geometry): `% >= 24x24px` (WCAG 2.2 SC 2.5.8), `% >= 44x44px` (Apple HIG), and `elementFromPoint` occlusion checks.
  - Material Design 3 spacing: `0` adjacent button pairs with gap `< 8dp` (excluding full-width list/accordion rows).
  - Reflow, clipping & wrapping: `0px` horizontal overflow (WCAG 1.4.10), `0` clipped text nodes (`scrollWidth > clientWidth + 2`), and `0` compact buttons wrapping to 2+ lines.
  - Typography & contrast: `%` text `< 12px` on mobile and WCAG 2.1 AA computed contrast with alpha-blending over translucent ancestors (explicitly marking non-deterministic backgrounds such as images/gradients/`backdrop-filter` as `unverifiable` instead of false positives).
- **Opt-In Opinionated Layout Checks (Declared in `.uxruntime.json` Only):** Left-axis alignment (`leftAxisSelectors`) and mobile header chrome density (`headerMaxControls`), so diverse web layouts (dashboards, e-commerce, centered landings) get zero false positives out of the box.
- **Monotonic Ratchet (`ux-runtime-baseline.json`):** Baseline can only hold steady or improve; regressions exit `1`.
- **Modular Architecture (< 500 LOC per file):** Split into `scripts/audit-runtime.mjs`, `scripts/lib/cdp-client.mjs`, `scripts/lib/runtime-server.mjs`, `scripts/lib/runtime-probes.mjs`, and `scripts/lib/runtime-baseline.mjs`.
- **Skills & Docs Parity:** Update `code-level-ux-auditor/SKILL.md` and `qa-auditor/SKILL.md` (Step 7 conditional to UI/layout diffs or `.uxruntime.json`, including anti-Goodhart guidance), plus `.playbook-manifest.json`, `README.md`, and `llms.txt`.

### Explicit Non-Goals
- Interactive DOM scenarios (opening mobile drawers/menus, modals, multi-step clicks) are deferred to `PLAY-125`.
- Bundling Playwright, Puppeteer, or any npm runtime dependency.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria

<!-- AC:BEGIN -->
- [ ] #1 `playbook audit-runtime --url <url>` and `--cmd <cmd> --port <port>` execute via zero-dependency CDP on Node >= 18 without adding any npm dependencies, and clean up browser/server handles on exit.
- [ ] #2 Default matrix evaluates `360x800`, `375x812`, and `1280x800` (plus optional themes/locales via flags or `.uxruntime.json`) and supports `--screenshots <dir>`, `--format human|json`, and `--strict`.
- [ ] #3 Universal invariants (touch targets & occlusion reusing `physical-hit-test.mjs`, M3 `< 8dp` adjacent button gap, horizontal overflow, text clipping, compact button wrapping, mobile `< 12px` text, and alpha-blended AA contrast with `unverifiable` fallback) run deterministically and exit `1` on failure.
- [ ] #4 Opinionated geometry checks (`leftAxisSelectors`, `headerMaxControls`) run only when configured in `.uxruntime.json` and produce zero false positives when omitted.
- [ ] #5 `--update-baseline` and `--ratchet` persist and enforce monotonic non-regression against `ux-runtime-baseline.json`; `playbook gate` invokes `audit-runtime` only when `.uxruntime.json` is present.
- [ ] #6 `code-level-ux-auditor/SKILL.md`, `qa-auditor/SKILL.md`, `README.md`, `llms.txt`, and `.playbook-manifest.json` are updated in parity; all new modules stay under 500 LOC and `npm run check:all` plus `npm run audit:harness:strict` exit `0`.
<!-- AC:END -->
