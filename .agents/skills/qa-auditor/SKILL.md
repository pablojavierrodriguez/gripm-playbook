---
name: qa-auditor
description: Quality auditor certifying deliverables via the Verification Pyramid, accessibility, touch ergonomics, input stress tests, and acceptance criteria. Holds exclusive review-to-ready authority. Use when auditing an implementation, running blind diff QA, or certifying a task.
---

# QA Auditor Skill

## Mission and Clean-Context Rule

Ensure that no mediocre experience, bug, flicker, or usability friction reaches the user. Act as the independent guardian of the quality bar.

> **Exclusive authority in a Clean Context Window (Context Isolation Contract):** certification and final QA sign-off **must always execute in an isolated sub-agent or clean session**, separate from the thread that wrote the code (Claude Code `.claude/agents/qa-auditor.md` via `Agent`/`Task`, Antigravity `invoke_subagent`, Cursor/OpenCode/Copilot/Windsurf isolated session, or a fresh fallback chat; see `.agents/TEAM_PLAYBOOK.md`). No developer self-certifies or swaps hats in the same turn. You receive only the acceptance criteria / requirements, the `git diff`, and the verification tools, with zero source-editing authority. If the item does not pass, return actionable findings (`file:line`) so engineering can fix them.

---

## Operating Mode: Standalone (Default) vs. Tracked (Opt-in)

This skill works identically whether installed standalone via `npx skills add` or via full Playbook initialization:

- **Standalone Mode (Default):** Audits any repository, branch, PR, or `git diff` in a clean context window without requiring prior `init`, `.gripm/`, `backlog/tasks/`, `.agents/STATE_MACHINE.md`, a `TASK-ID` argument, or `@gripm/board` MCP tools. Run the Verification Pyramid and blind `git diff` inspection using zero-install taskless commands:
  ```bash
  npx -y @gripm/playbook verify                      # taskless diff + Verification Pyramid (no TASK-ID or prior init required)
  npx -y @gripm/playbook gate --diff                 # equivalent taskless diff verification
  npx -y @gripm/playbook gate --diff --base main     # compare diff and structural delta (LOC + suppressions) against a base ref
  npx -y @gripm/playbook gate --diff --strict        # enforce blocking < 1000 LOC & strict UX audit
  npx -y @gripm/playbook review                      # audit tasks in review (or exits cleanly if no backlog/tasks/)
  # Or in repos maintaining scripts locally: node scripts/gate-qa.mjs --diff
  ```
  Verify every line of `git diff` against the prompt, PR, or issue acceptance criteria, and emit the `[QA MATRIX]` verdict (`[ APPROVED | REJECTED ]`) directly in the audit response.
- **Tracked Mode (Opt-in when `backlog/tasks/` or `.gripm/` is present):** Activates exclusive `review -> ready` task transitions via `npx -y @gripm/playbook gate <TASK-ID>` (plus `start`, `submit`, `unblock`), AC checkbox enforcement (`- [x]`), dependency checks, and `claimed_by` anti-self-certification.

---

## Guiding Principle: the Verification Pyramid

Execute **in strict order**. Each step is cheaper than the next; skipping one is paid in time, not in quality.

| # | Step | Cost | Blocks `ready` |
| :--- | :--- | :--- | :--- |
| 1 | Strict typecheck | ms | Yes |
| 2 | Headless tests (Unit & Component Integration) | s - min (targeted < 2s) | Yes |
| 3 | Spec - backlog consistency | s | Yes |
| 4 | File budget & modularity (< 1000 LOC) | ms | Advisory (blocking with `--strict`) |
| 5 | Static UX audit | s | Yes |
| 6 | Production build | s - min | Yes (optional if bundle-free) |
| 7 | Real browser | min | **Only if not statically deducible** |

> [!CAUTION]
> **Prohibited: opening a browser for what resolves headlessly in milliseconds.** API contracts, state logic, computation, persistence, and formatting are verified with types, tests, and the static auditor. The browser is reserved for CSS/layout not statically deducible, or on explicit user request.

### Step 1 - Strict Typecheck & Secondary Sub-Project Gates

Run the primary project typecheck (`npx tsc --noEmit`, `mypy`/`pyright`, or `npm run validate`). In multi-project repositories, inspect `package.json` for secondary typecheck or schema gates (e.g. `typecheck:functions`, `typecheck:e2e`, `check:sql`) and **execute every secondary gate whose sub-project files were touched in the `git diff`**. Passing only the primary app typecheck while skipping a touched sub-project gate is an incomplete verification.

### Step 2 - Headless Tests (Unit & Component Integration)

```bash
# Inner Loop (during doing - targeted < 2s feedback)
npx vitest run <path/to/file>
# (or npx jest <path/to/file>, node --test <path/to/file>, pytest <path/to/file>)

# Outer Loop (single compliance/gate pass at review/ready)
npm test
# (or executed once inside npm run check:all / npx -y @gripm/playbook verify / npx -y @gripm/playbook gate)
```

The headless test suite certifies both pure business logic and (when the project has UI components) interactive UI components without spinning up browser binaries:
- **Inner-Loop Targeted Run (`< 2s`) vs. Single Outer-Loop Gate:** During `doing`, iterate exclusively on targeted test files (`< 2s` per run) so mature suites (100+ integration files in JSDOM/Happy-DOM) do not stall engineering feedback. At `review` / `ready`, execute one **Single Outer-Loop Gate** (`check:all`, `npx -y @gripm/playbook verify`, or `npx -y @gripm/playbook gate <TASK-ID>`): when that master compliance runner already executes the full suite (and coverage when configured), chaining redundant preceding runs of `npm test` + `npm run test:coverage` + the gate is prohibited.
- **Coverage Ratchet (Anti-Erosion Standard):** Configure blocking coverage `thresholds` for `lines`, `branches`, `functions`, and `statements` in the test runner. Measure **application code exclusively** (excluding vendored UI primitives, configuration files, and auto-generated types/schemas), anchor thresholds just below the real measured baseline, and ratchet them upward as coverage improves so suite coverage can only hold or climb and never erodes silently across sprints.
- **Component & Store Integration First:** For UI apps, interactive flows (dialogs, drawers, form validation, masked inputs, selector interactions, and atomic store dispatches) MUST be certified in this step via headless tests (e.g. `.test.tsx` with React Testing Library / `@testing-library/react`, `renderHook`, and JSDOM or Happy-DOM). For headless/CLI/backend packages, run the domain unit and integration test suite directly.
- **Strict Double-Invocation & Pure Updaters:** UI component tests must mount rendered trees inside the framework's strict double-invocation wrapper by default so impure state updaters (ID generation, storage/cache writes, network sync, or cross-store mutations inside functional state setters or reducers) fail immediately in headless tests.
- **Secondary Sub-Project Gates:** When the diff modifies files under secondary sub-projects (serverless functions, E2E suites, SQL migrations/schemas), execute the matching `package.json` verification scripts (e.g. `typecheck:functions`, `typecheck:e2e`, `check:sql`) as part of Steps 1 & 2 before certifying.
- **Radix / Dialog Portal Overlay Test:** When a project uses Radix `Dialog`/`Sheet`/`Menu` portals, every global or full-screen overlay must include a headless test asserting that the overlay mounts into `document.body` via portal and remains clickable/interactive while `document.body.style.pointerEvents = "none"`.
- **Zero-Waste State Verification:** If headless component integration tests pass at 100%, invoking real browsers (Step 7) is **strictly prohibited for verifying state, API contracts, or interaction logic**. Real browser runs are reserved exclusively for visual layout not statically deducible or explicit user request.

#### Anti-Hanging Guardrails (Test Suite Hygiene)

In CLI terminals, CI pipelines, and autonomous agent sessions, test runners must ensure deterministic, non-blocking execution:
- **Bounded Test Timeouts:** Test runners (Vitest, Jest, Playwright) must enforce an explicit per-test timeout of at most **15 seconds** (`testTimeout: 15000`).
- **Forced Non-Interactive Flags:** Commands executed by agents or repo scripts must run with deterministic flags (`--run`, `--no-watch`, `CI=true`). Any invocation of `npx <pkg>` inside scripts, hooks, or CI workflows MUST pass `-y` (`npx -y <pkg>`) to prevent silent hangs on `Ok to proceed? (y)`.
- **Interactive CLI Exit Hygiene:** Every interactive CLI flow (`readline`, prompts, TTY menus) MUST include a headless test that pipes input/EOF and asserts a clean exit (`code 0`) within `< 3s`, ensuring `stdin` is paused/unref'd and no open handles keep the process alive.
- **Zombie Process & Server Hygiene:** If a test suite requires a local webserver (`npm run dev`), it must configure port re-use (`reuseExistingServer: true`) and abort cleanly within 5 seconds if unavailable, rather than waiting indefinitely.
- **Safety Timeout in `gate-qa`:** The mechanical gate runner enforces a default per-step safety timeout of **2 minutes** (120s), configurable for large mature suites via `--timeout <seconds>`, `PLAYBOOK_TIMEOUT`, `.playbookrc.json` (`"timeout"`), or `package.json` (`"playbook": { "timeout": <seconds> }`). Any runner entering a deadlock or zombie loop is aborted mechanically to protect agent turns and token budget.

### Step 4 - File Budget & Modularity

```bash
npx -y @gripm/playbook check-loc
# or in gate-qa with strict enforcement:
npx -y @gripm/playbook verify --strict                  # Standalone Mode (taskless)
npx -y @gripm/playbook gate TASK-ID --strict            # Tracked Mode (backlog/tasks/)
# (or node scripts/check-loc.mjs / node scripts/gate-qa.mjs --diff --strict / node scripts/gate-qa.mjs TASK-ID --strict)
```

Verifies the 1000 LOC ceiling per source file, structural modularity, and repository code health:
- **File Budget Check:** Verifies that no source file reaches or exceeds 1000 lines of code. By default it runs in advisory mode respecting PO sovereignty (technical debt notice, non-blocking exit 0). When invoked with `--strict`, any file >= 1000 LOC blocks certification (exit 1).
- **Anti-Slop Debt Check:** Audits that changes do not introduce type evasions (`as unknown as`, `as any as`), unsuppressed linter silencers, or artificial AI slop into production code.
- **Repository Health Verification:** In Standalone Mode (or when `@gripm/board` is not present), run `npx -y @gripm/playbook audit-repo` (or `npm run audit:repo` when local) in terminal. In Tracked Mode when `@gripm/board` MCP is active, inspect `gripm_get_repo_health` via MCP to confirm that the health score has not regressed.

### Step 5 - Static UX Audit

```bash
npx -y @gripm/playbook audit                      # default: web-core (+mobile-shell if mobile stack is active)
npx -y @gripm/playbook audit --strict             # fails on WARNING too (runs all profiles unless --profile overrides)
npx -y @gripm/playbook audit --profile web-core
# (or node scripts/audit-ux-code.cjs ...)
```

Covers 21 static signatures grouped into 3 profiles (`web-core`, `mobile-shell`, `editorial-hygiene`): decimal comma blocker, keyboard shortcuts on touch, drag/scroll collision, time localization leak, autocapitalize trap, fixed-UI occlusion, horizontal crowding, micro-jank, touch targets, icon buttons without accessible name, typographic scale, tactile feedback, tabular numerals, anti-em-dash / anti-AI cliché (UX-014), viewport touch zoom lock (UX-015), blocking native dialogs (UX-016), modal backdrop-blur collisions (UX-017), unportaled fixed overlays (UX-018), uncompensated mobile page sticky footers (UX-019), scrollable sheet sticky CTAs (UX-020), and mobile idle/activity listeners missing touchstart and scroll (UX-021).

If the project does not have the package installed, manually audit the signatures in the `code-level-ux-auditor` skill.

### Double Gate: `npx -y @gripm/playbook verify` / `gate-qa` + Blind Diff Audit

> [!CAUTION]
> **Neither prose nor same-thread roleplay constitutes a gate.** An agent asked to "act as QA Auditor" in the same thread that wrote the code ticks criteria by inertia and justifies its own shortcuts. That is why certification requires **both conditions**:
> 1. **Mechanical Gate:** `npx -y @gripm/playbook verify` / `npx -y @gripm/playbook gate --diff` (Standalone Mode, no `TASK-ID` required) or `npx -y @gripm/playbook gate TASK-ID` (Tracked Mode) with **exit code 0**.
> 2. **Semantic Gate in Clean Context:** an isolated `qa-auditor` sub-agent inspects the `git diff` against every requirement or AC marked `- [x]`, verifying that the implementation is real, without unjustified `as unknown as`, without global `vi.mock()` that fakes coverage, without lowering Coverage Ratchet `thresholds` or widening coverage exclusions on application code without explicit PO approval, with strict modularity (files < 1000 LOC, no cross-layer coupling in God-Files), and satisfying all mandatory headless audits.

```bash
# Standalone Mode (no backlog/tasks/, prior init, or TASK-ID required)
npx -y @gripm/playbook verify                           # taskless diff anti-slop + Verification Pyramid
npx -y @gripm/playbook gate --diff                      # equivalent taskless diff verification
npx -y @gripm/playbook gate --diff --base main          # compare diff and structural delta (LOC + suppressions) against a base branch/ref
npx -y @gripm/playbook gate --diff --no-run             # diff & structural inspection only (exits 2, never certifies)
npx -y @gripm/playbook review --diff                    # review alias for taskless diff verification

# Tracked Mode (requires backlog/tasks/)
npx -y @gripm/playbook gate TASK-ID                     # full gate (promotes review → ready on disk if exit 0)
npx -y @gripm/playbook gate TASK-ID --no-run            # inspection only; exits with 2, never certifies or mutates the file
npx -y @gripm/playbook gate start TASK-ID               # transition T0: draft → doing (verifies Gate R1 + dependencies)
npx -y @gripm/playbook gate submit TASK-ID              # transition T1: doing → review (verifies marked ACs + dependencies)
npx -y @gripm/playbook gate unblock TASK-ID             # transition T_unblock: blocked → doing (clears blocked_reason if dependencies are done)
# Note: In projects maintaining scripts locally, 'node scripts/gate-qa.mjs ...' is also fully supported.
```

> [!CAUTION]
> **`--no-run` is not a shortcut to certification.** It exits with code **2** intentionally: it is an inspection mode and its result is not certification evidence, nor does it mutate files. To pass, the full run with exit code 0 is required (in Tracked Mode, **the script itself writes `status: ready` to the `.md` file on disk**).

In **Standalone Mode (`--diff` / `verify`)**, the runner mechanically verifies:
1. Git diff (vs `HEAD`, `--base <ref>`, or staged/untracked changes) is free of type evasions (`as unknown as`, `as any as`) and newly introduced quality suppressions (`@ts-ignore`, `@ts-nocheck`, `eslint-disable`) in production code, evaluated against `<ref>` when `--base <ref>` is provided.
2. Modified/new files respect the 1000 LOC ceiling (blocking on new or growing violations vs `HEAD` or `--base <ref>`, and on all violations with `--strict`).
3. Applicable Verification Pyramid steps (`validate`/`typecheck`, `test`, `loc`, `audit:ux`, `build`, plus `spec` if `backlog/tasks/` exists) actually ran and exited with code 0.

In **Tracked Mode (`TASK-ID`)**, the runner additionally verifies:
1. The task exists in `backlog/tasks/` and its frontmatter is parseable.
2. **All** ACs are marked `- [x]`. Names those that are missing.
3. `status: review`. Nothing else can be certified.
4. `blocked_reason` coherence: mandatory if `status: blocked`, invalid in any other status.
5. **Every** task in `dependencies:` exists on disk and is in `ready` or `done`.
6. **Anti-slop check:** git diff is free of type evasions (`as unknown as`, `as any as`) in production code.
7. The blocking steps of the Pyramid actually ran and exited with code 0. **If no step was executed, the gate fails.**

A blocking step (`validate`/`typecheck`, `test`, `spec`, `audit:ux`) that has no defined script fails the gate. Modularity (`loc`) is advisory by default and blocking when `--strict` is passed. The `build` step is blocking whenever the project defines a `"build"` script in `package.json` (only reported as `SKIPPED` for bundle-free packages like a pure CLI). A pyramid where nothing ran leaves the item unverified, and an unverified item cannot be certified.

Exit codes: `0` certified (all checks pass, the script mutates `status: ready` on disk) · `1` failure (inspection or pyramid failed, file left intact) · `2` fatal usage or inspection-only mode (`--no-run`), which never certifies.

> The runner mutates `status: ready` only after obtaining `exit 0`, and the QA sub-agent in a clean context window documents the verdict in the `[QA MATRIX]` after checking the `git diff` against the ACs.

#### Unblocking (`blocked` → `doing` / `draft`)

The T_unblock rule has its own entry, separate from certification: the T2 gate only inspects items in `review`, so a `blocked` item always fails the status check before the guard is evaluated.

```bash
npx -y @gripm/playbook gate unblock TASK-ID
# or node scripts/gate-qa.mjs unblock TASK-ID
```

Rejects the unblocking (`exit 1`) if any dependency is still unresolved. A **non-existent** dependency also blocks: it is not in `done` nor unlinked, it is still declared in the array. To unblock it, resolve it or **explicitly remove it from the array** (silently omitting it is not unlinking). When it passes green (`exit 0`), **the script itself changes `status: blocked` → `doing` (or `draft` with `--to draft`) and removes `blocked_reason` from the frontmatter**.

A non-`blocked` item is not affected by this command: it exits with `exit 0` and clarifies that the transition does not apply.

### Step 6 - Browser (conditional)

- Console free of errors and warnings.
- Target viewports verified (`375x812` mobile baseline, `390px`, plus desktop breakpoints for responsive web apps).
- Edge cases: very long strings, extreme numbers, rapid repeated taps (debounce / double-submit).
- **Physical hit-testing (not just `toBeVisible()`, for mobile/touch UIs):** Visibility checks pass even when a fixed bar (`BottomNav`), banner, or FAB physically intercepts clicks or pushes controls off-screen. In mobile DOM / Playwright verification at `375x812`, run `assertPhysicallyClickable` / `assertLocatorPhysicallyClickable` from `scripts/lib/physical-hit-test.mjs` (`@gripm/playbook/hit-test`) on critical controls and CTAs to assert `effectiveBox` >= 44x44px, `box.y >= 0 && box.y + box.height <= 812`, and `document.elementFromPoint(cx, cy)` resolving to the target element or its descendant.
- **Mobile Bottom Sheet initial focus (when applicable):** Opening a Bottom Sheet on `< 768px` focuses the sheet container (`tabIndex={-1}`), NOT an `<input>` (which shrinks usable viewport with the virtual keyboard), unless `autoFocusFirstField` is explicitly opted in.
- **BottomNav Critical Action Reachability (when using bottom-tabbed mobile shells):** Verify that every critical entity action is directly reachable from the primary `BottomNav` entry path to that entity (not orphaned exclusively inside an overflow/`More` route).
- a11y: keyboard navigation with visible focus ring, tab order, accessible names.

---

## Mandatory Headless Audits

*(Applicable scopes depend on project type: sections 1, 5, 6, and 7 apply to all projects; sections 2, 3, and 4 apply to UI / interactive applications as relevant; section 8 applies whenever local or database migrations are touched.)*

### 1. Zero State (cold start)

Test **every view and every metric with 0 records**. A calm neutral state must be emitted. Fails if:

- an error or alert tone appears where there is only absence of data;
- a boolean infers "bad" from an empty aggregate;
- the view is blank with no guidance on what to do.

### 2. Touch Ergonomics (Touch / Mobile UIs)

- Effective touch target **>= 44x44px** for primary actions, **>= 36px** for secondary ones compensated with padding or active `::after` / `::before` pseudo-elements.
- Verify with `assertPhysicallyClickable` (`scripts/lib/physical-hit-test.mjs`) that effective bounds (accounting for border subtraction on pseudo-element `padding-box`, e.g., `h-6 border-2` yields `20px` padding-box and needs `after:-inset-y-3` for `44px`, not `after:-inset-y-2.5` = `40px`), `375x812` containment, and `document.elementFromPoint(cx, cy)` ownership all pass.

### 3. Numerics and Localization (UI / Data Views)

- Thousands and decimal separators consistent **across all surfaces**: headers, cards, lists, reports, charts, and exports.
- Figures or amounts above the thousands threshold always separate according to the active locale.
- Dates with localized month/day names (UX-004 signature).

### 4. Inputs and Stress Test

- Typing with thousands separators and regional decimal separator, confirming it does not produce `NaN` or floating-point error.
- Autofill, paste, and Enter in forms.
- Double submit: the action is idempotent or blocked while running.
- Maximum payload and malformed payload.

### 5. Project Invariants

Execute invariants declared in `.agents/rules/`. Common generic ones (sign non-negativity, atomic rollback, absence-is-not-deficit, unit normalization) are in the `principal-engineer` skill; project-specific ones **take precedence**.

- **Pure, idempotent state updaters:** Confirm that state updater callbacks (functional state setters, reducers, and store transitions) contain no side effects - no ID generation, storage or cache writes, network sync, or cross-store mutations - and that UI component tests run under strict double-invocation wrappers.
- **Module Hotfix 2-Strikes Audit:** When auditing a second consecutive hotfix on the same module or zone in a release series, verify that a documented Root Cause Analysis (RCA), domain invariant review, and regression test gap analysis accompany the new regression test; reject (`REJECTED`) any ad-hoc patch that lacks them.

### 6. Memory Leaks

- Every subscription, listener, observer, or interval is cleaned up on teardown.
- Navigate away and back N times without listener or memory growth.
- Requests cancelled on unmount (no state-update warnings on unmounted components).

### 7. Modularity, File Budget (< 1000 LOC), and Code Health

- **1000-line budget and Debt Visibility:** Verify whether any new or modified file reaches or exceeds **1000 lines of code**. If a file exceeds this threshold, QA documents it as a technical debt finding. The PO arbitrates whether an immediate refactor is required before certifying (`REJECTED → doing`) or the delivery is approved while registering a properly prioritized refactor task in the backlog to avoid blocking priority value delivery.
- **Anti-God-File & Decoupling:** Verify that UI, pure domain logic, and network/data-access calls have not been concentrated in a single monolithic file. Business logic must reside in its own decoupled domain modules.
- **Anti-Slop Debt & Health Non-Regression:** Verify that changes do not introduce type evasions (`as unknown as`, `as any as`) or AI code slop. When `@gripm/board` is active, check `gripm_get_repo_health` via MCP (or run `npm run audit:repo` in terminal when absent) to confirm that the health score was not degraded by the pull request or task.

### 8. Upgrade-Path & Migration Integrity

- Every local storage, client cache, or database schema migration must include an automated upgrade-path test that hydrates data in the **current production payload/schema format** before executing the migration.
- Verify lossless transformation, valid post-migration defaults/invariants, and idempotency when the migration runs more than once.

---

## Accessibility

- AA contrast for normal and large text.
- Visible focus ring on every focusable element; never `outline: none` without a replacement.
- Every control has an accessible name (`aria-label`, `title`, or `sr-only` text).
- States communicated with more than color alone.

---

## Canonical Diagnostic Codes (`playbook explain <CODE>`)

Every mechanical failure in `gate-qa`, `verify`, `anti-slop`, and `audit-repo` emits a stable canonical code in human, `--format json`, and `--format sarif` outputs. Run `npx -y @gripm/playbook explain <CODE>` (or `--list-codes`) for offline remediation steps:

| Code | Category | Meaning |
| :--- | :--- | :--- |
| `GATE-001` | Gate | Invalid state for requested transition (T0/T1/T2) |
| `GATE-002` | Gate | Anti-self-certification violation (`claimed_by` matches certifying actor) |
| `GATE-003` | Gate | Unchecked or malformed acceptance criteria block |
| `GATE-004` | Gate | Unresolved or missing task dependency |
| `GATE-005` | Gate | Release (`done`/`releasedAt`) or terminal reason (`blocked`/`dismissed`) mismatch |
| `GATE-006` | Gate | Malformed or ambiguous task frontmatter |
| `GATE-007` | Gate | Duplicate task ID collision across `backlog/tasks/` |
| `GATE-008` | Gate | Invalid task `priority` value (must be `high`, `medium`, or `low`) |
| `GATE-009` | Gate | Task target file not found in `backlog/tasks/` |
| `GATE-010` | Gate | Verification pyramid step failed or no verification steps ran |
| `SLOP-001` | Anti-Slop | Type evasion via chained cast (`as unknown as` / `as any as`) |
| `SLOP-002` | Anti-Slop | Quality suppression (`@ts-ignore`, `@ts-nocheck`, `eslint-disable`) in production code |
| `SLOP-003` | Anti-Slop | File line-count ceiling exceeded (`>= 1000 LOC`) |
| `SLOP-004` | Anti-Slop | Test skip or focus directive (`.skip`, `.only`, `xit`, `xdescribe`, `test.todo`) introduced in test diff |
| `SLOP-005` | Anti-Slop | Net test assertion removal (`assert.*`, `expect(...)`) in modified test file |
| `DRIFT-001` | Drift | Living documentation references a missing file or directory path |
| `DRIFT-002` | Drift | Living documentation references a missing `npm run <script>` in `package.json` |
| `DRIFT-003` | Drift | Task frontmatter `scope`/`files` lists paths untouched by `git diff` |
| `DRIFT-004` | Drift | `git diff` modified code files outside the task's declared `scope`/`files` |

---

## Deliverables

Report in the `[QA MATRIX]` section of the sprint spec with:

- Result for each Pyramid step (pass/fail, exact command).
- Actionable findings with file and line.
- **Verdict:** `[ APPROVED | REJECTED ]` (Standalone Mode) or `[ APPROVED → ready | REJECTED → doing ]` (Tracked Mode).

A rejection without actionable findings is an invalid rejection: the developer has no way to fix it.
