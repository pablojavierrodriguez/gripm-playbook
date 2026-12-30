---
name: code-level-ux-auditor
description: Audits source code statically for mobile UX anti-patterns, gesture and scroll collisions, fixed-UI occlusion, render jank, touch targets, and accessibility. Use when reviewing UI code, running audit-ux, or checking viewports, virtual keyboards, or a11y.
---

# Code-Level UX Auditor Skill

## Mission and Philosophy

User experience quality is not a coat of paint: **it is programmed into the code**. The bugs that frustrate users the most (stuck drag, scroll jumps, inputs that reject the comma, content hidden behind the bottom bar, 15 FPS stutter, buttons with no accessible name) carry **unequivocal static signatures** in the source code.

This skill defines the inspection rules and delegates mechanical detection to a declarative rules runner.

---

## Operating Mode: Standalone (Default) vs. Tracked (Opt-in)

This skill works identically whether installed standalone via `npx skills add` or via full Playbook initialization:

- **Standalone Mode (Default):** Runs directly on any repository, `git diff`, or source directory without requiring prior `init`, `.gripm/`, `backlog/tasks/`, `.agents/STATE_MACHINE.md`, or `@gripm/board` MCP tools. Execute `npx -y @gripm/playbook audit` (zero-install in any repository, or `node scripts/audit-ux-code.cjs` / `auditProject({ root })` when installed locally), or manually inspect the 21 signatures below against changed UI files.
- **Tracked Mode (Opt-in when `backlog/tasks/` or `.gripm/` is present):** Automatically executes as Step 5 of `npx -y @gripm/playbook gate <TASK-ID>` and can read `"audit.profiles"` from `.gripm/config.json` alongside `.uxaudit.json`.

---

## ⚙️ Tooling: the rule catalog is the source of truth

Detection is **not** hardcoded in the script. It lives in `scripts/ux-rules.json`, the canonical source of truth shared by this skill and the runner:

```bash
npx -y @gripm/playbook audit                      # human report (defaults to web-core; +mobile-shell if mobile stack is active)
npx -y @gripm/playbook audit --profile all        # run all profiles (web-core, mobile-shell, editorial-hygiene)
npx -y @gripm/playbook audit --profile mobile-shell
npx -y @gripm/playbook audit --strict             # fails on WARNING too (runs all profiles unless --profile is specified)
npx -y @gripm/playbook audit --format json        # structured JSON output (--json also supported)
npx -y @gripm/playbook audit --list-rules
npx -y @gripm/playbook audit --rule UX-006
npx -y @gripm/playbook audit --update-baseline    # snapshot what was already reviewed
npx -y @gripm/playbook audit --url http://localhost:3000                 # live browser UX audit (360x800, 375x812, 1280x800)
npx -y @gripm/playbook audit --cmd "npm run dev" --port 3000 --screenshots ./ux-shots --ratchet
```

### Runtime Browser UX Audit (`--url` / `--cmd`)

When a change touches layout, responsive CSS, localization, themes, or touch controls, run the zero-deps runtime browser audit via `playbook audit --url <url>` (or `--cmd "<start command>" --port <port>`):

- **Zero-config universal matrix:** Evaluates `360x800` (narrow Android), `375x812` (iOS), and `1280x800` (Desktop) via Chrome DevTools Protocol (CDP), checking WCAG 1.4.10 horizontal overflow, touch targets (`>= 24px` WCAG 2.2 SC 2.5.8 / `>= 44px` HIG via `scripts/lib/physical-hit-test.mjs`), `elementFromPoint` occlusion, Material Design 3 `< 8dp` adjacent button spacing, clipped text, compact button wrapping, mobile `< 12px` text, and alpha-blended WCAG 2.1 AA contrast (`unverifiable` fallback for gradients/`backdrop-filter`).
- **Optional project config:** Place runtime overrides (`url`, `cmd`, `port`, `viewports`, `themes`, `locales`, declarative interactive `states` with bounded actions `click` / `focus` / `waitForSelector` / `waitMs`, and opt-in layout checks `leftAxisSelectors` / `headerMaxControls`) under `"runtime"` inside `.uxaudit.json`. Use `--ratchet` / `--update-baseline` for monotonic `ux-runtime-baseline.json` enforcement across base and interactive states.
- **Anti-Goodhart rule:** Inspect `--screenshots` across `360px`, locales, and Dark/Light themes instead of delegating manual visual QA to the user. Fix crowded mobile headers by simplifying chrome or collapsing secondary actions into a menu - never by inflating desktop buttons in mobile just to satisfy a metric.

When `@gripm/playbook` is already installed in `package.json`, the local `playbook audit ...` bin (or `npm run audit:ux`) is an equivalent shorthand.

- **Profile-scoped by default:** Rules are grouped into three profiles: `web-core` (universal web/UI invariants), `mobile-shell` (`BottomNav` clearance, portaled overlays, sticky footers, mobile `Sheet`/`Drawer` slots), and `editorial-hygiene` (anti-em-dash / copy checks). By default, `audit` runs `web-core` and automatically includes `mobile-shell` when a mobile stack or dependency (`@capacitor/*`, `react-native`, `expo`, `@ionic/*`, or mobile playbook stack) is active. Pass `--profile <name[,name]|all>` or configure `"profiles": [...]` in `.uxaudit.json` (or `.gripm/config.json` under `audit.profiles`) to customize.
- **The engine is stack-agnostic.** Rules that depend on a library declare `requires.deps` and skip themselves when the dependency is not in the project's `package.json`. The engine contains no file or project names.
- **Severities:** `ERROR` (breaks tactile functionality, fails the audit without `--strict`), `WARNING` (degrades, fails with `--strict`), `INFO` (hygiene).
- **Suppression:** `// ux-audit-ignore` disables every rule on that line; `// ux-audit-ignore UX-004` disables only that one. Per-project opt-out lives in `.uxaudit.json` (`disableRules`, `exclude`, `profiles`), where `exclude` accepts glob patterns including `**/` for zero or more directory levels (e.g. `**/generated/*.tsx`, `src/legacy/**`).
- **Baseline:** `audit-ux-baseline.json` records observations already reviewed, so the auditor can be adopted on a codebase that already has hundreds of findings without silencing the gate or drowning in unrecoverable noise. `npx -y @gripm/playbook audit --update-baseline` rewrites the snapshot (and with `--format json` emits the standard JSON schema including `src`, `summary`, and `baseline`). **`ERROR` is never absorbed:** a severity that breaks the build is never silenced by a file.

### Anatomy of a unit

The engine segments the file into **JSX elements**, and each element exposes three granularities. Picking the right one is what separates a precise rule from one that floods the report with false positives:

| Field | What it includes | What it is for |
| :--- | :--- | :--- |
| `text` | Only the opening tag and its attributes | `line`, `alsoLine`, `unlessLine` - the signature lives on the element that carries it, and the finding points at that element, not its wrapper |
| `ownContent` | The opening tag, the closing tag, and its own text nodes, **excluding** descendants | `alsoContent` - "is this element the one rendering the value?" |
| `scopeText` | The element **plus** all of its descendants | `needsContent`, `unlessContent`, `unlessVisibleText` - "does this element contain that?" |

Example that separates the last two:

```tsx
<div className="card">
  <span>{format(date, "MMMM yyyy")}</span>
</div>
```

On the `<div>`, `needsContent: ["MMMM"]` matches (the `<span>` is its descendant), but `alsoContent: ["MMMM"]` does **not** - the `MMMM` lives inside the child, not in the div's own content. On the `<span>`, both match.

That distinction is why `UX-004` reports the `<span>` that renders the date rather than the `<div>` wrapping it.

- `unlessVisibleText: true` suppresses the rule when the element renders visible text. No token list can express that, and it is what separates a labelled button from an icon-only one: `<button><span>Save</span></button>` is accessible with no `aria-*` attribute at all.
- `withinComponent: ["Dialog", "Modal"]` runs the rule only when the element is rendered inside one of the specified JSX components. It inspects the real AST ancestor tree rather than fragile file names, supporting dotted notation (e.g. `<Dialog.Content>` matches `"Dialog"`).
- `unlessComponent: ["Tooltip"]` suppresses the finding when the element is rendered inside one of the specified components.
- `onlyFile` is the counterpart of `unlessFile`: the rule runs **only** when the file path contains one of the substrings (e.g. scoping to specific folders or modules).

### Project-specific rules

A project that needs its own signatures **does not fork the engine**. It declares its own catalog in `.uxaudit.json` (each rule declaring at least one detection signature: `line`, `alsoContent`, `lineRegex`, or `alsoContentRegex`) and its rules run alongside the canonical ones:

```json
{ "src": "src", "rules": "audit-ux.local-rules.json" }
```

> [!CAUTION]
> **`UX-NNN` is reserved** for `scripts/ux-rules.json`. A local catalog using that pattern is rejected with an error. This is what guarantees that a `UX-009` means the same thing in every consumer: when a project read its own `UX-009` as "touch target" while the skill documented something else, the catalog stopped being trustworthy. Pick a different prefix.

For what the declarative catalog cannot reach, import the engine instead of copying it:

```js
const { auditProject } = require('@gripm/playbook/scripts/audit-ux-code.cjs');
const { findings, summary } = auditProject({ root: process.cwd() });
```

Importing the module does **not** run an audit; only executing it as a binary does. `auditProject` returns `{ rulesVersion, profiles, srcDir, summary, findings, unreadable, absorbed }` and neither prints nor exits, so the consumer owns presentation.

> [!IMPORTANT]
> **Maintenance rule:** if you add a new signature, its `id` must exist on **both** sides (`ux-rules.json` and this table) with the same title, severity, and a valid `profile` (`web-core`, `mobile-shell`, or `editorial-hygiene`). `UX-001..UX-008` are historical IDs: **never renumber them**. New signatures are added starting from `UX-009`.

---

## 📋 Canonical signature catalog

### 1. [UX-001] · ERROR · Regional decimal comma blocker (input[type=number])
- **Profile:** `web-core`
- **Signature:** `<input type="number">` used to capture decimal numeric values.
- **Impact:** On mobile keyboards configured for comma-decimal locales (such as European and LATAM regions), the numeric pad often shows only `,` and hides `.`, while the HTML5 `type="number"` standard rejects the comma in WebKit/Blink: empty value or silent error.
- **Fix:** `inputMode="decimal"` with bidirectional locale-aware format/parse helpers.

### 2. [UX-002] · INFO · Physical keyboard shortcuts leaking into touch layouts
- **Profile:** `web-core`
- **Signature:** `<kbd>` chips, the `⌘` glyph, or `Ctrl+` labels without responsive hiding.
- **Impact:** On a smartphone there is no physical keyboard and no Command key; these elements pollute headers and mobile action bars.
- **Fix:** wrap in `hidden sm:inline-flex` or gate with `useIsMobile()`.

### 3. [UX-003] · WARNING · Drag gesture colliding with a scroll container
- **Profile:** `web-core`
- **Signature:** `<Reorder.Group>` or `drag="y"` inside an `overflow-y-auto` container without compensating scroll.
- **Impact:** The browser interprets vertical movement as native scroll and fires `pointercancel`, freezing the drag halfway. Previous scrolling also desynchronizes coordinates, so the items jump.
- **Fix:** native Pointer Events with `setPointerCapture`, GPU transforms, parent-scroll detection, and edge auto-scroll. Always keep accessible up/down controls.
- **Gating:** requires `framer-motion` / `motion`.

### 4. [UX-004] · WARNING · Temporal localisation leak (month/day names without locale)
- **Profile:** `web-core`
- **Signature:** `format(date, "MMMM yyyy")` or `format(date, "EEEE")` with no locale argument.
- **Impact:** Mixed UI ("January 2026", "Monday") inside an otherwise localised product.
- **Fix:** import the locale and pass it: `format(date, 'MMMM yyyy', { locale: activeLocale })`.
- **Gating:** requires `date-fns`.

### 5. [UX-005] · ERROR · Autocapitalise / autocorrect trap on identity inputs
- **Profile:** `web-core`
- **Signature:** `<input type="email">` without `autoCapitalize="none"` or value normalisation.
- **Impact:** iOS/Android keyboards force an initial capital or append a trailing space after autofill, causing the recurring invalid-credentials error.
- **Fix:** `inputMode="email" autoCapitalize="none" autoCorrect="off" spellCheck={false}` plus normalising with `.trim().toLowerCase()`.

### 6. [UX-006] · WARNING · Fixed bottom UI occluding scrollable content
- **Profile:** `mobile-shell`
- **Signature:** scrolling views with `pb-16` / `pb-20` / `pb-24` while a fixed bottom bar or FAB is present, instead of `pb-32` + `safe-area-inset-bottom`.
- **Impact:** The last rows of the list are physically covered and unreachable.
- **Fix:** `pb-32` (or a CSS variable derived from the bar height) plus `env(safe-area-inset-bottom)` on the scroll container.

### 7. [UX-007] · INFO · Horizontal crowding on mobile cards (< 640px)
- **Profile:** `web-core`
- **Signature:** a `flex ... justify-between` row packing 3 or more complex nodes (icon + label + status + badge + value) with no `truncate` and no wrap.
- **Impact:** Long titles overlap or push the value outside a 375px viewport.
- **Fix:** two-level invariant - row 1 identity and value, row 2 context/chips. `min-w-0` on child columns and secondary actions collapsed into a menu.

### 8. [UX-008] · WARNING · Micro-Jank: synchronous I/O or heavy compute per frame
- **Profile:** `web-core`
- **Signature:** writes to `localStorage`/`sessionStorage`, `JSON.stringify`, or `fetch()` inside `onScroll`, `onPointerMove`, `onTouchMove`, `onDrag`, `onWheel`, or `requestAnimationFrame` handlers.
- **Impact:** Frame rate drops from 60 to under 15 FPS, with perceptible lag during touch interaction.
- **Fix:** keep gesture state in memory and persist with debounce on release.
- **Note:** heuristic detection; review every finding manually.

### 9. [UX-009] · WARNING · Sub-44px touch target
- **Profile:** `web-core`
- **Signature:** an interactive element with an explicit size under 36px (`h-5..h-8`, `w-5..w-8`, `size-6..size-8`) with no padding, `hitSlop`, or compensating `min-*`.
- **Impact:** Below ~36px the target falls short of the 44×44px accessibility minimum and causes mis-taps.
- **Fix:** `min-h-[44px] min-w-[44px]`, padding, or `hitSlop` of at least 8px per axis.

### 10. [UX-010] · WARNING · Icon-only button without an accessible name
- **Profile:** `web-core`
- **Signature:** a button rendering only an icon, with no `aria-label`, `title`, or visually hidden text.
- **Impact:** The screen reader announces an unnamed button; the control is unusable.
- **Fix:** `aria-label` (preferred) or an `sr-only` span.

### 11. [UX-011] · INFO · Arbitrary font size outside the canonical type scale
- **Profile:** `web-core`
- **Signature:** `text-[Npx]` with a value outside the design system scale.
- **Impact:** Typographic drift - two components render the same semantic size at different values.
- **Fix:** use the canonical scale (`text-xs`, `text-sm`, `text-base`, `text-lg`) or promote the value to a documented token.

### 12. [UX-012] · INFO · Clickable element without tactile feedback
- **Profile:** `web-core`
- **Signature:** an element with `onClick` and `cursor-pointer` but no `active`/`hover` state transition.
- **Impact:** Touch has no hover, so the user gets no confirmation that the tap registered.
- **Fix:** add an active state (`active:scale-[0.98]`, `active:bg-secondary`), ideally with `transition`.

### 13. [UX-013] · INFO · Numeric value without tabular numerals
- **Profile:** `web-core`
- **Signature:** figures or metrics rendered by a formatter (`toLocaleString`, `Intl.NumberFormat`, numeric formatter) without `tabular-nums` or a data monospaced face.
- **Impact:** Proportional-width digits cause horizontal micro-jumps when the value changes.
- **Fix:** apply `tabular-nums` (or the project's monospaced token) to every numeric column.

### 14. [UX-014] · WARNING · Anti-em-dash / anti-AI cliché in UI or metadata
- **Profile:** `editorial-hygiene`
- **Signature:** An em-dash (`—`) or en-dash (`–`) in UI text, titles, options, or user-facing metadata instead of the standard hyphen (` - `).
- **Impact:** An artificial AI cliché that degrades product craftsmanship, creates typographic inconsistency, and violates the global standard-hyphen directive in AGENTS.md.
- **Fix:** Replace the em-dash (`—`) or en-dash (`–`) with a standard hyphen surrounded by spaces (` - `).

### 15. [UX-015] · WARNING · Viewport touch zoom lock
- **Profile:** `web-core`
- **Signature:** `<meta name="viewport">` or viewport configuration with `maximum-scale=1`, `user-scalable=no`, or `user-scalable=0`.
- **Impact:** Blocks the pinch-to-zoom gesture on mobile devices, degrading accessibility for users with low vision and violating WCAG 1.4.4.
- **Fix:** Remove `maximum-scale=1` and `user-scalable=no` (or `user-scalable=0`) from the viewport meta to allow touch scaling.

### 16. [UX-016] · WARNING · Blocking native dialog in UI code
- **Profile:** `web-core`
- **Signature:** `window.confirm()`, `window.alert()`, `window.prompt()`, or bare `confirm()`, `alert()`, `prompt()` in UI code.
- **Impact:** Synchronously freezes the browser event loop, blocking animations, background tasks and layout, breaking PWA immersion and failing WCAG accessibility (focus trapping and screen-reader accessibility).
- **Fix:** Replace with non-blocking accessible dialogs (e.g. Radix UI `AlertDialog`, Headless UI `Dialog`, or custom modal component in a portal).

### 17. [UX-017] · WARNING · Mobile modal backdrop-blur compositor collision
- **Profile:** `web-core`
- **Signature:** `backdrop-blur` combined with reduced opacity background (`bg-*/95`, `bg-*/90`, `bg-opacity-`) inside modal or sheet surface.
- **Impact:** Breaks GPU hardware layer composition on iOS Safari (WebKit) and Android Chromium, causing the modal to render fully translucent or flickering with black artifacts.
- **Fix:** Separate the blurred backdrop scrim (`fixed inset-0 bg-black/50 backdrop-blur-sm`) from the modal content container (`relative bg-background` with 100% opacity).

### 18. [UX-018] · WARNING · Unportaled fixed overlay stacking context trap
- **Profile:** `mobile-shell`
- **Signature:** Overlay or modal/sheet backdrop using `fixed inset-0` with `z-30`/`z-40`/`z-50`/`willChange` without `createPortal` or Portal primitive.
- **Impact:** When rendered inside an ancestor with `will-change`, `transform`, `filter`, or `opacity` animation wrappers, an unportaled fixed overlay is trapped inside the parent stacking context and physically occluded behind BottomNav or floating chrome even when declaring `z-50`. In addition, full-screen lock or security overlays coexisting with Radix `Dialog`/`Sheet`/`Menu` fail if they lack explicit `pointer-events-auto` (because Radix sets `pointer-events: none` on `document.body` while a modal is open) or are mounted asynchronously behind `React.lazy`/`Suspense` (leaving an interactive mount gap).
- **Fix:** Render modal, dialog, sheet, and full-screen lock/security overlays into `document.body` via `createPortal(..., document.body)` or a Radix Portal primitive outside animated page wrappers. For full-screen lock/security overlays coexisting with Radix `Dialog`/`Sheet`/`Menu`, also:
  1. Render into `document.body` via `createPortal(..., document.body)`,
  2. Set explicit `pointer-events-auto` on the overlay root (to override Radix `document.body` `pointer-events: none`), and
  3. Import and mount synchronously (no `React.lazy`/`Suspense` mount gap).

### 19. [UX-019] · WARNING · Mobile page sticky bottom footer occluded by BottomNav
- **Profile:** `mobile-shell`
- **Signature:** Page-level `sticky bottom-0` action bar without mobile BottomNav vertical compensation (`bottom-16 md:bottom-0 z-30`).
- **Impact:** On mobile viewports with a persistent fixed bottom navigation bar, page action footers anchored at `sticky bottom-0` sit directly behind BottomNav and become unreachable to taps.
- **Fix:** Offset the sticky footer above mobile BottomNav using `sticky bottom-16 md:bottom-0 z-30` (or `calc` with bottom chrome height + safe area).

### 20. [UX-020] · WARNING · Scrollable sheet body sticky footer hides CTA on mobile scroll or keyboard
- **Profile:** `mobile-shell`
- **Signature:** `sticky bottom-0` element placed inside a `Sheet`, `ResponsiveSheet`, `Drawer`, `Dialog`, or `Modal` instead of a dedicated non-scrolling `footer` slot.
- **Impact:** Sticky CTAs nested inside an `overflow-y-auto` sheet body jump, clip, or scroll out of the touchable area when the mobile software keyboard resizes the viewport.
- **Fix:** Pass actions via the component `footer` slot (e.g. `footer={...}` or `<SheetFooter className="shrink-0 bg-background border-t p-4">`) outside the scrollable body container.

### 21. [UX-021] · WARNING · Mobile idle/activity listeners missing touchstart and scroll
- **Profile:** `web-core`
- **Signature:** Global inactivity or idle timer registering `window`/`document` `pointerdown`, `mousedown`, `mousemove`, or `keydown` listeners without `touchstart` and `scroll` (`{ passive: true, capture: true }`).
- **Impact:** On mobile touch devices, users frequently read and scroll without triggering `mousemove`, `keydown`, or `pointerdown` events. An idle or auto-lock timer that omits `touchstart` and `scroll` triggers prematurely while the user is actively reading or scrolling.
- **Fix:** Register `touchstart` and `scroll` listeners with `{ passive: true, capture: true }` alongside pointer/keyboard activity listeners on global idle or inactivity timers, and remove all listeners in teardown.

---

## 📱 Mobile Micro-Ergonomics & Touch Heuristics

### Focus Lifecycle Isolation in Modals & Safe Sheet Default Focus
- **Anti-Pattern:** Autofocus hooks in modals depending on form state or mutating callbacks (e.g. `useEffect(() => { inputRef.current?.focus(); }, [isOpen, formState.isDirty])`), OR indiscriminately focusing the first `<input>` when mounting a mobile Bottom Sheet (`< 768px`).
- **Symptom:** Typing mid-form resets focus when `isDirty` flips, and opening a mobile Bottom Sheet immediately pops the software keyboard, cutting the usable viewport roughly in half before the user reads or confirms actions.
- **Rule:**
  1. Autofocus effects must depend **strictly and exclusively** on open state (`[open]` or `[isOpen]`), never on form values, dirty state, or un-memoized handlers.
  2. On mobile (`< 768px`), Bottom Sheets must focus the dialog/sheet container (`tabIndex={-1}`) by default and only focus the first `<input>` when explicitly opted in via `autoFocusFirstField`.

### Physical Hit-Testing & Pseudo-Element Padding-Box Math
- **Anti-Pattern:** Relying on DOM presence or `toBeVisible()` alone at `375x812`, or estimating pseudo-element expansion (`after:-inset-y-*`) from outer height without subtracting borders.
- **Math:** An `absolute` `::after` / `::before` pseudo-element is anchored to the element's **padding-box** (border-box minus border widths). For example, `h-6 border-2` gives `24px - 4px = 20px` padding-box: `after:-inset-y-2.5` only expands to `40px` (fails `44px`), whereas `after:-inset-y-3` reaches `44px`.
- **Rule:** Validate critical mobile CTAs and compact expanded controls with `assertPhysicallyClickable` / `assertLocatorPhysicallyClickable` (`scripts/lib/physical-hit-test.mjs`), confirming effective `>= 44x44px`, `[0..812]` vertical bounds, and `document.elementFromPoint(cx, cy)` ownership.

### Virtual Keyboard Collision Prevention
- **Anti-Pattern:** Capturing PIN, OTP, or numeric amounts with an in-app custom on-screen keypad while leaving the `<input>` open to native OS software keyboard invocation.
- **Symptom:** The native mobile keyboard pops up over the in-app numpad, obscuring controls and triggering viewport height jumps.
- **Rule:** When rendering an in-app keypad or virtual touch keyboard, configure target inputs with `inputMode="none"` and `readOnly` (or intercept touch events) to keep the OS keyboard suppressed.

---

## ✅ Pre-merge acceptance checklist

- [ ] Do text/email inputs have `autoCapitalize` and sanitisation?
- [ ] Do numeric inputs use `inputMode="decimal"` and locale-aware parsing?
- [ ] Does the scrollable container have enough clearance against fixed bottom UI (`pb-32` + safe area, when a mobile bottom bar or FAB is present)?
- [ ] Do interactive elements have an effective 44x44px target (when using `::after` / `::before` in mobile/touch layouts, verified from padding-box via `assertPhysicallyClickable` in `scripts/lib/physical-hit-test.mjs`, e.g. `after:-inset-y-3` on `h-6 border-2`)?
- [ ] When using mobile Bottom Sheets (`< 768px`), do they focus the dialog container (`tabIndex={-1}`) by default and enable input autofocus only via explicit opt-in (`autoFocusFirstField`)?
- [ ] If there is drag, does it run with `setPointerCapture` and GPU acceleration?
- [ ] Do dates with month/day names carry an explicit locale?
- [ ] Do figures and numeric columns use `tabular-nums`?
- [ ] Does every icon-only button have an accessible name?
- [ ] Do UI text, titles, and metadata use the standard hyphen (` - `) and avoid em-dash (`—`) or en-dash (`–`)?
- [ ] Does the mobile viewport allow pinch zoom without locking it (no `maximum-scale=1` nor `user-scalable=no`)?
- [ ] Does the UI avoid synchronous blocking dialogs (`window.confirm`, `alert`, `prompt`) in favor of accessible `AlertDialog` primitives?
- [ ] In modals and sheets, is `backdrop-blur` isolated to the scrim overlay rather than combined with translucent backgrounds on the modal surface?
- [ ] Do fixed modal/sheet overlays (`fixed inset-0`) render through `createPortal(..., document.body)` or a Portal primitive when used in a shell with animated wrappers or `BottomNav`, and do full-screen lock/security overlays coexisting with Radix `Dialog`/`Sheet`/`Menu` additionally declare `pointer-events-auto` and synchronous (non-`React.lazy`/`Suspense`) mounting (`UX-018`)?
- [ ] On mobile-shell views with fixed bottom navigation, do page-level `sticky bottom-0` action footers compensate `BottomNav` clearance (`bottom-16 md:bottom-0 z-30`, `UX-019`)?
- [ ] Do Sheet/Dialog CTAs use an anchored `footer` slot or `<SheetFooter>` outside scrollable containers instead of `sticky bottom-0` inside the scrollable body (`UX-020`)?
- [ ] Do global idle or inactivity timers register `touchstart` and `scroll` with `{ passive: true, capture: true }` alongside pointer/keyboard activity listeners (`UX-021`)?
- [ ] Are modal autofocus effects isolated to `[open]`, avoiding re-focus triggers on `isDirty`?
- [ ] Do custom in-app keypad inputs specify `inputMode="none"` and `readOnly` to prevent native keyboard collision?
- [ ] Does the manual review catch decorative overload (background gradients and orbs, stacked `backdrop-blur` across several surfaces, uniformly large shadows) that degrades text contrast or flattens visual hierarchy? Look for the cumulative effect on text and surface edges, not the isolated technique: the vice appears through repetition, and a technique justified on one plane becomes noise across three.
- [ ] Does `npx -y @gripm/playbook audit --strict` (or `node scripts/audit-ux-code.cjs --strict`) exit green?

> [!NOTE]
> Decorative overload **has no mechanical signature**: the same `backdrop-blur` is correct in one sheet and slop in five. It is a manual-review item, not a runner finding. If it ever becomes declarable, its signature must be added to `scripts/ux-rules.json` first and only then documented here.
