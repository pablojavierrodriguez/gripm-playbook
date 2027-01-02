# Changelog

All notable changes to this project are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

---

## [3.5.1] - 2027-01-02 - Anti-Slop Gate Hardening and Fail-Closed Onboarding Warnings

### Fixed

- **Anti-Slop Gate Enforcement with `--allow-unverified`:** Fixed a bug where `playbook verify --allow-unverified` (and `gate --diff --allow-unverified`) could exit `0` in repositories without `test`, `typecheck`, or `build` scripts even when anti-slop diagnostics (`SLOP-*`) or structural failures were present. Static and anti-slop failures now always exit `1` and report `VERIFY FAILED`, and the `VERIFY UNVERIFIED` hint prioritizes `--fast` for static-only checks.

### Improved

- **Clear Onboarding Warnings for Fail-Closed Hooks & Verification:** `playbook init` and `playbook hooks install` now detect when `package.json` lacks a real `test`, `typecheck`, `validate`, `lint`, `check`, or `build` script (ignoring npm's default placeholder `test` script) and emit an explicit warning (plus `warnings[]` in `hooks install --json`) explaining that `verify` and `pre-push` hooks fail closed as `UNVERIFIED` until a script is added or `--fast` is used.
- **Offline & Mirrored CI Documentation:** Updated `README.md` to accurately describe fail-closed `VERIFY UNVERIFIED` behavior and recommend installing `@gripm/playbook` as a local `devDependency` for offline or mirrored CI environments.

---

## [3.5.0] - 2026-12-30 - Zero-Dependency Runtime UX Auditor, Interactive State Testing, and Unified CLI DX

### Added

- **Zero-Dependency Runtime UX & Mobile Browser Auditor (`playbook audit --url` / `--cmd`):** Connects to any local Chrome, Chromium, Edge, Brave, or Playwright browser via native Chrome DevTools Protocol (using `globalThis.WebSocket` on Node 22+ with a built-in zero-dependency RFC 6455 fallback for Node 18/20) to verify real rendered layout invariants across a default 3-viewport matrix (`360x800` narrow Android, `375x812` iOS, `1280x800` Desktop), optional `--themes` and `--locales`, and `--screenshots <dir>`. Detects horizontal overflow, clipped text, multi-line compact buttons, sub-minimum touch targets (WCAG 2.2 SC 2.5.8 & Apple HIG), element occlusion, Material Design 3 button spacing, mobile typography legibility, and real alpha-blended WCAG 2.1 AA contrast, with monotonic baseline ratcheting (`ux-runtime-baseline.json`) and opt-in layout geometry rules in `.uxaudit.json` (`"runtime"`).
- **Declarative Interactive States for Runtime Audits (`.uxaudit.json` -> `"runtime".states`):** Define bounded UI interaction flows (`click`, `focus`, `waitForSelector`, `waitMs`) scoped by viewport, theme, or locale to audit mobile menus, modals, drawers, and focused inputs. Each state runs on a fresh navigation for full DOM isolation, captures dedicated per-state screenshots, emits clear `UX-RT-STATE-ACTION` diagnostics on selector timeouts, and ratchets independently under `<WxH>:<theme>:<locale>#<state>` baseline keys.
- **Automatic Opt-In Runtime Gate in `playbook gate`:** When a project opts in by declaring `"runtime"` inside `.uxaudit.json` (with `url` or `cmd` + `port`), `playbook gate` automatically runs the runtime UX audit as part of the Verification Pyramid while staying completely silent and zero-friction for projects without runtime configuration.

### Improved

- **Unified Public CLI Surface & Actionable DX Policy:** Simplified `playbook --help` to 5 core everyday commands (`init`, `verify`, `audit`, `gate`, `release`) while keeping all legacy aliases 100% backwards-compatible, standardized `--json` flag parity alongside `--format json` across all CLI subcommands, added concise 1-line remediation hints on exit-1 failures, and codified the CLI & Gate DX Policy (`.agents/rules/cli-dx-policy.md`) for future gates and tools.

---

## [3.4.0] - 2026-12-27 - Zero-Token Hooks, Harness Health Auditor, Lean AGENTS Template, and Canonical PR CI

### Added

- **Zero-Token Native Hooks (`playbook hooks install`):** Installs deterministic Git `pre-push` hooks (comparing against `@{upstream}` so committed violations are caught before push) and Claude Code `Stop` hooks (fast static diff gate exiting with code `2` and `stderr` feedback while respecting `stop_hook_active` to avoid infinite loops), enforcing quality without spending prompt tokens on the happy path. Supports `--target auto|git|claude|all`, `--yes`, `--dry-run`, and `hooks status`.
- **Cross-Harness Instruction & MCP Bloat Auditor (`playbook audit-harness`):** Scans `AGENTS.md`, `CLAUDE.md`, `.cursorrules`, `.github/copilot-instructions.md`, and `.mcp.json` / `.cursor/mcp.json` for oversized context files, all-caps prompt boosters, redundant generic rules, and eager MCP tool bloat, with `--strict` and `--format json` support.
- **Canonical PR CI Template (`templates/ci-pr-template.yml`):** Added a PR-first CI workflow template (installed via `--ci`) featuring anti-duplicate `concurrency` (`${{ github.workflow }}-${{ github.head_ref || github.ref_name }}`), zero-dependency `git diff` path-filtering for docs-only and backlog-only commits on `dev`/PRs (always running the full suite on `main` and `workflow_dispatch`), and a single `quality` job safe for Branch Protection.

### Improved

- **Unhobbled Lean `AGENTS.md` & CLI-to-Docs Parity:** Trimmed the default generated `AGENTS.md` to ~55 lines of non-discoverable project essentials (zero all-caps boosters and zero uninstalled skill links), expanded mechanical prose-budget coverage across all core skills, and added automated CLI-to-README parity checks.
- **Hardened Verification Gates & Modernized CI Runners:** Made `VERIFY UNVERIFIED` exit with code `1` and blocked zero-test suites from passing as verified, added actionable `--solo` / `--as` guidance to `GATE-002` for solo developers, pinned `npx -y @gripm/playbook@<version>` in generated scripts, and upgraded `templates/ci-release-template.yml` and generated CI workflows to Node 22 with `actions/checkout@v5` and `actions/setup-node@v5`.

---

## [3.3.0] - 2026-12-25 - Minimalist Deterministic Init, Mechanical Anti-Gaming Gates, and Ecosystem Discoverability

### Added

- **Single Minimalist Deterministic `init` Default with Direct Opt-In Flags:** Simplified `npx @gripm/playbook init` to a single lean default (minimal `AGENTS.md` under 80 lines omitting UI/mobile rules on backend repos and omitting uninstalled skill links, mechanical gate scripts using `npx -y @gripm/playbook` when not installed locally so `npm run verify` works out of the box, detected IDE harness adapter including `--harness claude-code` alias, auto-detected stack packs, and portable lockfile - with zero orphan `.agents/agents/*.md` or CI templates unless opted in) with four explicit direct opt-in flags (`--board`, `--sprints`, `--roles`, `--ci`), while keeping legacy `--tier`, `--preset`, `--mode`, and `--methodology` flags silently backwards-compatible during `init` and `sync`.
- **Mechanical Test-Integrity Anti-Gaming Rules (`SLOP-004` & `SLOP-005`) & Honest `VERIFY UNVERIFIED`:** Added mechanical diff and untracked-file checks in `anti-slop` and `verify` that fail when agents introduce skipped or focused tests (`.skip`, `.only`, `xit`, `xdescribe`, `xtest`, `fit`, `fdescribe`, `test.todo`, `it.todo` - `SLOP-004`, including brand-new untracked test files) or remove assertions net-negatively in modified test files (`SLOP-005`), complete with `playbook explain` remediation entries and SARIF v2.1.0 coverage. `verify` now reports `VERIFY UNVERIFIED` (and fails under `--strict` with `GATE-010`) when `validate`/`typecheck`, `test`, and `build` are all skipped, and `gate <ID>` expands validation fallbacks to `typecheck`, `lint`, and `check`.
- **Honest Health Scoring, Modularity Ratchet (`check-loc --ratchet`) & Prose Budget:** Penalized near-ceiling danger hotspots (`800 - 999 LOC`) and Spec-to-Code Drift in `audit-repo` Health Score calculation, added `--update-baseline` / `--ratchet` (`.gripm/loc-baseline.json`) to `check-loc` so modular debt can only go down, pruned repetitive governance prose across `TEAM_PLAYBOOK.md` and core skills by ~70% with a mechanical size-budget test, and repositioned `README.md` around deterministic anti-slop gates and transparent enforcement boundaries.

### Improved

- **PR-First Release Gate, Simplicity Check & Docs Parity:** Unified `git-workflow.md` and `release-management` around a PR-first `dev -> main` CI gate, added a Simplicity & Subtraction gate to `pm-orchestrator`, added Public Surface & Docs Parity to `principal-engineer` and `qa-auditor`, and added Multi-Repo State Snapshot discipline.
- **Ecosystem & npm Discoverability:** Expanded `package.json` search keywords and added explicit absolute cross-links to `@gripm/board` (GitHub, npm, and live demo) across `README.md` and `llms.txt`.

---

## [3.2.0] - 2026-12-24 - Native GitHub Action with SARIF, Baseline Ratchet, Kanban-Pure Methodology, and Hygiene Lane

### Added

- **Native GitHub Action with SARIF Code Scanning & Job Summary (`action.yml`):** Added a zero-config composite GitHub Action (`uses: pablojavierrodriguez/gripm-playbook@v3`) that runs repository health audits, generates SARIF v2.1.0 output for GitHub Code Scanning, posts a structured Markdown score summary to `$GITHUB_STEP_SUMMARY`, and supports opt-in static UX auditing (`run-ux-audit: true`) with structured outputs (`score`, `sarif-file`, `critical-count`, `drift-count`, `ux-errors`, `passed`).
- **UX Baseline Ratchet & Absorbed-Debt Visibility (`audit-ux --ratchet`):** Added `--ratchet` and `--ratchet --check` modes to `audit-ux` so teams can monotonically tighten `audit-ux-baseline.json` (debt can only go down, never up) while blocking new unbaselined regressions and surfacing absorbed baseline debt prominently in audit reports.
- **Kanban-Pure Methodology Support (`--methodology kanban|scrum`):** Added `--methodology kanban|scrum` to `playbook init` and `playbook sync`, persisted in `.gripm/playbook-lock.json`. Projects initialized with `kanban` omit sprint spec templates (`docs/sprints/SPRINT_SPEC_TEMPLATE.md`) and adopt methodology-neutral Mode 3 delivery wording.
- **Formalized Maintenance / Hygiene Lane:** Documented and aligned the taskless Maintenance / Hygiene Lane (`chore:` / `refactor:` commits verified via `playbook gate --diff`, without creating micro-tickets) across `TEAM_PLAYBOOK.md`, `STATE_MACHINE.md`, and `release-management`.

### Improved

- **Portable Lockfile Paths & CI Release Template Hygiene:** Normalized `.gripm/playbook-lock.json` `playbook` references so local absolute paths are never persisted (emitting `@gripm/playbook` or relative paths instead), and added optional Playwright browser caching and single-gate CI guidance to `templates/ci-release-template.yml`.
- **Hardened Release & QA Guardrails:** Strengthened Stage 1 pre-deploy gates in `release-management` (open PR audit, SCA vulnerability audit, and two-stage `releases.json` status contract) and added `npx -y` plus interactive CLI exit hygiene checks to `qa-auditor`.

---

## [3.1.1] - 2026-12-21 - Interactive CLI Clean Exit and UX-021 Precision Fix

### Fixed

- **Interactive CLI Hang After Prompts (`playbook sync` & `playbook init`):** Fixed an unpaused and referenced `process.stdin` handle in `scripts/lib/terminal.mjs` that caused interactive CLI sessions to hang indefinitely after completing prompts instead of returning control to the shell. Also added line buffering so consecutive or pasted multi-line answers are never dropped.
- **Static UX Auditor `UX-021` False Positive on Debounced Shortcuts:** Removed generic `setTimeout` and `clearTimeout` tokens from the `UX-021` nearby matcher in `scripts/ux-rules.json` so components combining debounced inputs with global keyboard shortcuts (`Cmd+K`, `Ctrl+K`, `/`, `Escape`) are no longer misclassified as mobile-unfriendly idle timers, while continuing to flag genuine global inactivity and auto-lock listeners missing `touchstart` and `scroll`.

---

## [3.1.0] - 2026-12-20 - Release Governance v2, Canonical Diagnostics with SARIF, and Spec-to-Code Drift Detection

### Added

- **Two-Stage Release Governance & Mechanical Release Audit (`playbook release audit`):** Split release delivery into explicit Pre-Deploy (`dev -> main`) and Post-Deploy (after confirming production) stages, with a zero-network release auditor verifying version parity, bidirectional `done` / `releasedAt` integrity, `Production ⊆ done` drift, and editorial hygiene (`REL-001`..`REL-006`).
- **Config-Driven Release Notes Extraction (`playbook extract-notes`):** Added optional `.gripm/config.json` `release` hooks (`notesSource`, `syncCommand`, `backlogSyncCommand`, `reconcileCommand`, `baseBranch`), per-version Markdown release notes (`docs/releases/vX.Y.Z.md`), and streaming/validation flags (`--stdout`, `--title-only`, `--check`, `--strict`) with zero temporary files.
- **Canonical Diagnostic Codes, JSON/SARIF v2.1.0, and Offline Explainer (`playbook explain`):** Every failure across `gate-qa`, `verify`, `anti-slop`, and `audit-repo` now emits a stable canonical code (`GATE-001`..`GATE-010`, `SLOP-001`..`SLOP-003`, `DRIFT-001`..`DRIFT-004`) in terminal, `--format json`, and `--format sarif` outputs. Run `npx -y @gripm/playbook explain <CODE>` (or `--list-codes`) for concise offline remediation steps.
- **Zero-DSL Spec-to-Code Drift Detector (`audit-repo` & `gate-qa`):** Automatically scans living documentation (`docs/ARCHITECTURE.md`, `DOMAIN.md`, active ADRs, `.agents/rules/*.md`, and active tasks) for broken file paths and missing `package.json` scripts without requiring any external DSL, while ignoring code examples and superseded ADRs. Also supports optional `files` / `scope` frontmatter contrast against `git diff` during QA gating.

### Improved

- **Cross-Cutting Propagation, Portal Overlays & Multi-Project Gates:** Hardened core engineering, UX, and QA skills to enforce cross-cutting contract propagation, Radix/Dialog portal overlay testing, and secondary sub-project verification gates in monorepos and hybrid stacks.
- **Modular Core Scripts Strictly Under 500 LOC:** Kept `scripts/gate-qa.mjs` and `scripts/audit-engine.mjs` strictly below 500 lines of code with zero `check:loc` warnings across the entire repository.

---

## [3.0.0] - 2026-12-02 - Open Skills, Standalone Core, Progressive Governance, and Multi-Harness Support

`PLAY-062` · `PLAY-074` · `PLAY-075` · `PLAY-076` · `PLAY-077` · `PLAY-078` · `PLAY-079` · `PLAY-080` · `PLAY-081` · `PLAY-082` · `PLAY-083` · `PLAY-087` · `PLAY-088` · `PLAY-089` · `PLAY-090` · `PLAY-091` · `PLAY-092` · `PLAY-093` · `PLAY-094` · `PLAY-095` · `PLAY-096` · `PLAY-097` · `PLAY-100` · `PLAY-101` · `PLAY-102` · `PLAY-103` · `PLAY-104` · `PLAY-105` · `PLAY-106`

### Breaking Changes

- **Standalone Mode & `lite` Tier as Default:** Core role skills, `init`, and `verify` / `gate --diff` now default to **Standalone Mode** and the zero-ceremony `lite` tier when `@gripm/board` or `backlog/tasks/` is absent, eliminating mandatory backlog file creation and heavy initial ceremony. Teams using `@gripm/board` or tracked sprints can opt into `standard` or `strict` via `--tier`.
- **Profile-Scoped Static UX Audits (`web-core` Default):** `audit-ux` now categorizes its 20 AST signatures across `web-core`, `mobile-shell`, and `editorial-hygiene` profiles, defaulting to `web-core` (auto-adding `mobile-shell` when a mobile stack is active, or running everything via `--profile all` / `--strict`).

### Added

- **Root `skills/` Mirror for `skills.sh` & `npx skills add`:** Exposed all 17 canonical role and stack skills under `skills/<skill-name>/SKILL.md`, with automated mirror synchronization (`npm run skills:sync`) and byte-level parity validation in `scripts/validate-repo.mjs`.
- **Taskless Diff & Pyramid Verification (`verify` / `gate --diff`):** Added zero-backlog diff inspection and Verification Pyramid execution across any Git repository (`npx -y @gripm/playbook verify`, `npx -y @gripm/playbook gate --diff`).
- **Actionable Slash Commands & Claude Code Plugin Marketplace:** Added 6 dual-mode commands (`/discover`, `/refine`, `/audit-ux`, `/audit-health`, `/qa-blind`, `/ship`) across `.agents/workflows/` and `.claude/commands/`, plus `.claude-plugin/plugin.json` and `.claude-plugin/marketplace.json`.
- **Multi-Harness Adapters & Native Claude Sub-Agents (`PLAY-062`):** Expanded `init` and `sync` to support `antigravity`, `claude` (generating native `.claude/agents/*.md` sub-agents), `cursor`, `copilot` (`.github/copilot-instructions.md`), `windsurf` (`.windsurf/rules/playbook.md` and workflows), `opencode` (non-destructive `opencode.json` merge), and explicit `--harnesses none`.
- **Five High-Demand Stack Packs:** Added `nextjs`, `typescript-strict`, `node-api`, `testing`, and `python-api` stack packs and skills under `.agents/stacks/` and `skills/`, with automatic dependency and config file detection.
- **Product Discovery & Architecture Reference Kits:** Added Progressive Disclosure templates (`prd-lean-template.md`, `pre-mortem-matrix.md`, `adr-template.md`, `opportunity-tree-jtbd.md`) under `pm-orchestrator` and `market-researcher`.
- **Zero-Install CLI Routing & Marketplace SEO (`llms.txt`):** Made `npx -y @gripm/playbook` (`audit`, `audit-repo`, `check-loc`, `verify`, `gate`, `review`) work safely from any external repository via symlink-aware entrypoint checks, published root `llms.txt`, and tuned skill frontmatter trigger descriptions under 300 characters.
- **Antigravity Native Plugin & Role Subagents (`PLAY-095`, `PLAY-096`):** Added root `plugin.json`, `assets/logo.svg`, and 6 native Antigravity role subagents (`agents/*.md`) with mechanical tool boundaries, synced via `npm run plugin:sync`.
- **Opt-In Cross-Platform Antigravity Hooks & Marketplace Readiness (`PLAY-097`):** Added root `hooks.json` (all hooks `"enabled": false` by default, zero blocking `PostToolUse` or `Stop` hooks) with portable Node `.mjs` handlers and `docs/ANTIGRAVITY_MARKETPLACE.md`.
- **Release Commit Entity & Go/No-Go Brief (`PLAY-089`):** Added `release(vX.Y.Z)` Conventional Commit support, mandatory Go/No-Go brief with rollback plan, and pure release commit discipline in `release-management`.
- **Backlog Integrity & Configurable Gate Timeouts (`PLAY-090`, `PLAY-093`):** Enforced mechanical `done <-> releasedAt` integrity in backlog inspection and gates, plus configurable global step timeouts (`--timeout`) with anti-hanging guardrails.
- **Hardened PWA Assets Validation (`PLAY-092`):** Enforced invariant manifest URL, `id`, Android 12+ splash screen, and maskable icon checks in `pwa-assets-audit`.
- **Engineering & Testing Guardrails (`PLAY-091`, `PLAY-094`):** Added pure state updaters, StrictMode resilience, upgrade-path testing, 2-strikes rule, inner-loop targeted tests, coverage ratchet, and inspect-setup-first guidance across core skills.
- **Architecture Decision Records (`docs/adr/`, `PLAY-101`, `PLAY-103`):** Added `docs/adr/README.md`, `ADR-001` (non-circular Antigravity agent schema validation, portable plugin read-first paths, and hardened `PreToolUse` boundaries), and `ADR-002` (portable `skills/` mirror without escaping links and standardized `npx -y @gripm/playbook` CLI contract).

### Changed

- **Harness-Agnostic Context Isolation Contract & Universal Core Skills:** Replaced Antigravity-only sub-agent syntax in `.agents/TEAM_PLAYBOOK.md`, `.agents/STATE_MACHINE.md`, `AGENTS.md`, and core `SKILL.md` files with a portable Context Isolation Contract and per-harness mapping table, while removing opinionated project-specific assumptions.
- **Language-Aware Conventional Commit Validation:** Extended `validate-commit-msg.mjs` and generated harness rules to honor configured commit languages (`en`, `es`, `bilingual`, `any`) in `lite` and `standard` tiers while retaining strict imperative English in `strict`.
- **CI, Repository Validator & Release Closure Hardening (`PLAY-106`):** Added `check:loc:strict` and `audit:repo:strict` to the CI `quality` job, switched GitHub Release extraction to `scripts/extract-release-notes.mjs`, enforced `FALLBACK_STACKS` parity against `.playbook-manifest.json`, removed the obsolete `scripts/audit-ux-code.cjs` `.locignore` exemption, and updated `CONTRIBUTING.md` and `docs/ROADMAP.md` for `v3.0.0`.

### Fixed

- **Manifest Version Parity (`PLAY-087`):** Enforced strict SemVer parity across `package.json`, `.playbook-manifest.json`, `plugin.json`, and lockfile.
- **Static UX False Positives (`PLAY-088`):** Eliminated false positives in `UX-016` (`.prompt()` method calls) and `UX-010` (member expressions in JSX children).
- **Antigravity Plugin `AGENTS.md` Isolation & Test Cache Hygiene (`PLAY-100`):** Removed `rules/AGENTS.md` from the Antigravity plugin bundle to prevent global `AGENTS.md` duplication across workspaces, added self-healing cleanup in `plugin:sync`, and isolated temporary npm caches in repo validation tests.
- **Antigravity Agent Schema & Hook Boundary Hardening (`PLAY-101`):** Replaced circular Antigravity agent validation with non-circular schema checks, fixed portable plugin read-first paths, and closed `PreToolUse` hook bypasses.
- **Gate Diff, LOC Checker & Actor Flag Fixes (`PLAY-102`):** Fixed false-green results in `gate --diff --base`, explicit file-target handling in `check-loc`, `--by=` actor parsing, and file paths containing spaces.
- **Portable `skills/` Links & Zero-Install CLI Guard (`PLAY-103`):** Resolved broken relative links in the root `skills/` mirror and standardized `npx -y @gripm/playbook` commands across agents and skills with mechanical validator enforcement.
- **Static UX Auditor Parser & Catalog Validation (`PLAY-104`):** Fixed JSX parser edge cases, glob exclusion matching, and local `.uxaudit.json` catalog validation in `audit-ux`.
- **Init, Sync, CI Templates & Multi-Harness Hygiene (`PLAY-105`):** Sanitized `init`, `sync`, CI release templates, terminal helpers, and multi-harness adapters.

### Upgrade Guide (v2.x -> v3.0.0)

- **Existing npm projects (`npx @gripm/playbook sync`):** Upgrades are non-destructive. `.gripm/playbook-lock.json` and legacy `.playbook-lock.json` are preserved, local customizations are protected via `sha256` provenance, and `.agents/skills/gripm/` is never removed.
- **Tracked vs. Standalone Mode:** Existing repositories with `backlog/tasks/` continue operating in Tracked Mode. New repositories without `backlog/tasks/` default to Standalone `lite` (pass `--tier standard` or `--tier strict` to opt into tracked governance).
- **Static UX Audit Profiles:** `audit-ux` defaults to `web-core` (auto-adding `mobile-shell` when a mobile stack is detected). Without a mobile stack, the default run no longer evaluates `UX-006` and `UX-018`..`UX-020` (`mobile-shell`) or `UX-014` (`editorial-hygiene`), so CI pipelines that rely on `audit-ux` as a quality gate become less strict. Pass `--profile all` or `--strict` in CI to keep the full `v2.x` rule catalog.
- **Antigravity Plugin Users:** Fresh installs of `v3.0.0` ship zero global rule files. If you previously installed a local pre-release copy containing `rules/AGENTS.md`, remove that file from your local Antigravity plugin folder (`~/.gemini/config/plugins/gripm-playbook/rules/`).

---

## [2.11.0] - 2026-11-14 - Mobile Occlusion Guardrails, Physical Hit-Testing, and Scoped Backlog Integrity

`PLAY-070` · `PLAY-071` · `PLAY-072` · `PLAY-073`

### Added

- **Static Mobile Occlusion & Stacking Context Rules (`UX-018`, `UX-019`, `UX-020`)** (`PLAY-070`). Added static detection for unportaled fixed overlays trapped in animated stacking contexts, sticky page footers lacking BottomNav offset compensation, and sticky bottom CTAs inside scrollable sheets, with `unlessFileContent` parser support.
- **Physical Mobile Hit-Testing Verifier (`assertPhysicallyClickable`)** (`PLAY-071`). Added `scripts/lib/physical-hit-test.mjs` validating 375x812 viewport bounds, `::before`/`::after` padding-box coverage, and `elementFromPoint` reachability, along with safe Bottom Sheet focus defaults.
- **BottomNav Critical Action Reachability Matrix** (`PLAY-072`). Enforced information architecture reachability checks across `pm-orchestrator`, `product-designer`, `qa-auditor`, and `mobile-ux-design` skills so primary mobile actions remain accessible from `BottomNav`.

### Fixed

- **Scoped Duplicate Task ID Detection in `gate-qa`** (`PLAY-073`). Unified duplicate ID classification across `gate-qa` and `task-inspection` to scope blocking checks to active sprints and `--strict` mode while reporting historical duplicates as non-blocking warnings.

---

## [2.10.0] - 2026-11-10 - Release Management Protocol, UX Quality Rules, and Progressive Disclosure

`PLAY-063` · `PLAY-064` · `PLAY-065` · `PLAY-066` · `PLAY-067` · `PLAY-068` · `PLAY-069`

### Added

- **Canonical Release Management Protocol & Delivery Skill** (`PLAY-063`). Standardized the universal 6-phase release lifecycle, objective SemVer 2.0 evaluation, customer-centric release notes formatting, and post-deploy backlog reconciliation (`ready` ➔ `done`).
- **Agnostic Release Notes Extractor and Reusable CI Template** (`PLAY-064`). Implemented `scripts/extract-release-notes.mjs` with Anti-Em-Dash normalization and multi-format support (`releases.json`, `RELEASE_NOTES.md`, `CHANGELOG.md`), alongside `templates/ci-release-template.yml` providing decoupled, idempotent publish workflows for npm and GitHub Releases.
- **Static UX Rules for Blocking Dialogs & Modal Blur** (`PLAY-065`). Introduced `UX-016` (detects native blocking dialogs such as `alert`, `confirm`, `prompt` in UI code) and `UX-017` (enforces `backdrop-blur` and proper modal focus containment) in the static UX audit engine.
- **Preventive File Budget Ceilings in Early State Transitions** (`PLAY-066`). Integrated file line-count budget checks (< 1000 LOC ceiling, >= 500 LOC warning) into `gate-qa submit T1`, catching modularity regressions early during the transition to review.
- **Headless Component Integration & Anti-Hanging Guardrails in QA** (`PLAY-069`). Enforced execution timeouts (2-minute default) with explicit error diagnostics across Verification Pyramid steps in `gate-qa`, eliminating silent test suite stalls.

### Changed

- **Progressive Disclosure & Anti-Bloat Architecture** (`PLAY-068`). Established a 4-tier progressive disclosure guideline for `AGENTS.md`, decoupling domain rules, security policies, and specialized skills to keep root agent instructions lightweight (< 150 LOC) and prevent LLM prompt bloat.
- **Ergonomic Directives in Canonical Agent Skills** (`PLAY-067`). Updated `principal-engineer`, `product-designer`, and `qa-auditor` skills with explicit directives for modal focus isolation, virtual keyboard mobile handling, and the empty array initialization invariant (`[]` instead of `undefined`).

---

## [2.9.1] - 2026-11-04

`PLAY-061`

### Fixed

- **Scope structural QA failures to task changes** (`PLAY-061`). Keep pre-existing LOC and suppression findings advisory in normal gate runs, block newly introduced regressions, and retain repository-wide enforcement with `--strict`.

---

## [2.9.0] - 2026-11-03

`PLAY-057` · `PLAY-058` · `PLAY-059` · `PLAY-060`

### Added

- **Package-first consumer sync and CLI-agnostic skills** (`PLAY-057`). Prevented consumer sync from copying Playbook runtime scripts, pruned legacy copies, and updated operational instructions to use package CLI commands.
- **Optional governance and configurable audit rigor** (`PLAY-058`). Added selectable governance rules, pragmatic and strict audit presets, and manual-override operation for initialization and sync.

### Changed

- **Modularized the UX auditor** (`PLAY-059`). Extracted JSX parsing and catalog/configuration handling into focused modules while preserving the public API and CLI behavior.

### Fixed

- **Bound QA root discovery to the task project** (`PLAY-060`). Prevented temporary task paths from treating ambient `.agents/` directories as project roots and scanning unrelated parent directories.

---

## [2.8.0] - 2026-11-02

`PLAY-050` · `PLAY-051` · `PLAY-052` · `PLAY-053` · `PLAY-054` · `PLAY-055` · `PLAY-056`

### Added

- **Canonical Codebase Health & Diagnostic Engine** (`PLAY-052`, `PLAY-053`). Implemented `scripts/audit-engine.mjs` (accessible via binary `audit-repo`, `playbook audit`, or programmatically). Provides automated multi-stack analysis (Node, React, Vue, TypeScript, Python, Rust, Go), test runner detection (vitest, jest, node:test, pytest, cargo test, go test), modularity budget scanning, quality anti-slop suppression auditing (@ts-ignore, @ts-nocheck, eslint-disable, console.log), hidden debt marker extraction (TODO, FIXME, HACK, BUG), and a deterministic weighted Health Score (0 - 100). Includes dedicated CLI flags (`--format json`, `--strict`, `--quiet`, `--exclude`) and unit test suite (`tests/audit-engine.test.mjs`).
- **Mechanical Health Gate Integration in `gate-qa` and CLI Routing** (`PLAY-054`). Integrated structural codebase health verification into `scripts/gate-qa.mjs` and binary routing via `scripts/lib/anti-slop.mjs`. Enforces modular file ceilings (< 1000 LOC, advisory by default to respect PO sovereignty, and blocking with `--strict` or when critical quality suppressions occur in audited diffs).
- **Initial Repository Diagnostic Protocol in Agent Skills** (`PLAY-055`). Updated canonical skills `principal-engineer/SKILL.md` and `pm-orchestrator/SKILL.md` to incorporate the Initial Repository Diagnostic Protocol. Mandates static health and modularity inspection (`playbook audit` or `audit-repo`) before modifying architecture, establishing baseline awareness of file ceilings, existing tech debt markers, and test harness availability.
- **Granular Component Selection and Quick Presets in `init` and `sync`** (`PLAY-051`). Modularized `scripts/init.mjs` and `scripts/sync-playbook.mjs` into dedicated libraries (`scripts/lib/selection.mjs`, `scripts/lib/sync-classifier.mjs`, `scripts/lib/cli-router.mjs`). Added support for Quick Presets ("Batteries Included") vs Granular Multi-Select ("Full Control"), enabling opt-in installation of individual agent roles, package.json scripts, and documentation templates, cleanly persisted in `.gripm/playbook-lock.json`.
- **Modular Audit Export and Board Synergy** (`PLAY-056`). Added modular selection for the `audit:repo` script in `selection.mjs` and manifest definitions, enabling consumer projects to adopt the static audit engine independently or synergistically alongside Gripm Board (`@gripm/board`).

### Changed

- **README Architecture Restructuring via Inverted Pyramid and Progressive Disclosure** (`PLAY-050`). Streamlined `README.md` from over 500 lines to under 250 lines, placing the pitch and Quickstart (`npx @gripm/playbook init`) directly in the first fold (first 35 lines). Consolidated Hub Orchestrator, clean-context QA subagent discipline, and operating modes into a cohesive visual overview, encapsulating advanced AST configuration and polyglot bridges into collapsible `<details>` sections.

---

## [2.7.1] - 2026-10-26

`PLAY-049`

### Fixed

- **Release Pipeline Consolidation & Anti-Premature-Tagging Guardrail** (`PLAY-049`). Eradicated duplicate deployment pipeline by retiring legacy `.github/workflows/publish.yml`, establishing `.github/workflows/ci.yml` as the single canonical release engine. Updated `git-workflow.md` and `pm-orchestrator/SKILL.md` to establish the Anti-Premature-Tagging Rule: in automated CI release pipelines, manual tag creation (`git tag vX.Y.Z`) is strictly prohibited. Pushing to `main` atomically delegates test verification, npm provenance publishing, annotated tag generation, and GitHub Release drafting to CI, eliminating race conditions and unverified GitHub releases.

---

## [2.7.0] - 2026-10-26

`PLAY-007` · `PLAY-033` · `PLAY-035` · `PLAY-036` · `PLAY-037` · `PLAY-038` · `PLAY-039` · `PLAY-040` · `PLAY-041` · `PLAY-042` · `PLAY-043` · `PLAY-044` · `PLAY-045` · `PLAY-046` · `PLAY-047` · `PLAY-048`

### Added

- **Anti-Dev-Production-Deploy Invariant & Canonical Release Protocol** (`PLAY-048`). Established Invariant #10 in `.agents/STATE_MACHINE.md` and `.agents/rules/git-workflow.md` strictly prohibiting production deployments from the `dev` branch or feature worktrees. Defined the canonical 7-step Release Deployment Protocol requiring fast-forward merge into `main` (`git merge dev --ff-only`) and mechanical deployment execution from `main` before marking items `done`, eliminating infrastructure state lies across consumer projects (e.g. Vercel deployments stamped with `branch: dev`).
- **Mandatory English Conventional Commits & Mechanical `commit-msg` Guardrail** (`PLAY-047`). Established canonical rule in `.agents/rules/git-workflow.md`, `AGENTS.md`, and adapters requiring 100% imperative English Conventional Commits across commit titles, branches, tags, and PRs, mandating agent translation when working from Spanish tickets. Added `scripts/validate-commit-msg.mjs` (invocable via `playbook commit-msg <file>` or `npm run validate:commit`) to mechanically reject commits with Spanish vocabulary or invalid syntax.
- **Mechanical Modularity Budget and Anti-Slop Diff Guardrail in `gate-qa`** (`PLAY-045`). Integrated modularity verification (`check:loc`) into the Verification Pyramid (advisory by default, blocking with `--strict`). Added deterministic anti-slop inspection in `scripts/lib/anti-slop.mjs` scanning `git diff` for chained type casts (`as unknown as`, `as any as`) in production code, blocking promotion on type safety evasions while safely ignoring tests and fixtures.
- **Systematic Debugging Protocol and Root Cause Tracing** (`PLAY-046`). Formalized 4-phase systematic debugging standard (Phase 1 Root Cause Analysis, Phase 2 Minimal Targeted Fix, Phase 3 Verification & Regression, Phase 4 Architectural Reflection) in `principal-engineer/SKILL.md` to prevent shallow patches and phantom regressions.
- **PWA Asset and Web Manifest Validator** (`PLAY-042`). Implemented `validate-manifest.mjs` in `.agents/stacks/pwa/skills/pwa-assets-audit/scripts/` to validate web app manifests, required fields, and referenced icon assets on disk, with parity enforcement in `validate-repo.mjs`.
- **Zero-Clutter Architecture and Framework Confinement in `.gripm/`** (`PLAY-041`). Lockfiles (`.gripm/playbook-lock.json`), backups (`.gripm/backups/`), baseline snapshots, and audit configuration files are cleanly segregated into `.gripm/`, preventing pollution of consumer project roots while preserving full backward compatibility with root legacy files.
- **Automated Orphan Pruning and Safe Legacy Script Cleanup** (`PLAY-041`). `sync-playbook.mjs` safely cleans obsolete unmodified skills upon rename and retires legacy runtime scripts previously copied to consumer `scripts/` directories, verifying unmanaged and customized files remain intact while eliminating manual maintenance debt.
- **Unified CLI Router and Standalone Package Binaries** (`PLAY-037`). Dedicated executable binaries in `package.json` (`playbook`, `gripm-playbook`, `gate-qa`, `audit-ux`, `check-loc`, `validate-commit`). A new CLI dispatcher in `scripts/lib/cli-router.mjs` handles subcommands (`init`, `sync`, `gate`, `audit`, `check-loc`, `commit-msg`, `review`, `help`), enabling zero-install execution via `npx @gripm/playbook <command>` across consumer repositories.
- **Package Portability and Dynamic Root Resolution** (`PLAY-037`). Core tools (`gate-qa.mjs`, `audit-ux-code.cjs`, `gate-review-items.mjs`) resolve the target project root dynamically (`--root`, `--cwd`, `GRIPM_ROOT`, `AUDIT_UX_ROOT`, or `process.cwd()`), allowing seamless execution from `node_modules/@gripm/playbook/`. When running via `playbook gate <ID>`, the Verification Pyramid autonomously executes packaged UX auditing and backlog checks even if the consumer repository lacks internal npm scripts.
- **Zero-Network Local Fallback for Sync and Init** (`PLAY-037`). `sync-playbook.mjs` and `init.mjs` automatically detect and synchronize from the local installed package bundle when `--remote` and `--source` are omitted, operating reliably in air-gapped, offline, and CI environments without network access.
- **AST-Based Component Scoping in UX Auditor: `withinComponent` and `unlessComponent`** (`PLAY-007`). Custom UX audit rules can now scope checks to enclosing JSX component hierarchies (e.g. `check.withinComponent: ["Dialog", "Modal"]`) by inspecting the real AST ancestor tree rather than relying on fragile file names. Supports dotted compound components (e.g. `<Dialog.Content>`). `onlyFile` is preserved for file-path filtering.
- **Ecosystem Focus and Polyglot Bridge Documentation** (`PLAY-035`, `PLAY-033`). Added explicit documentation in `README.md` defining the Node.js/TypeScript native foundation while providing lightweight `package.json` proxy recipes for Python, Go, Rust, and Makefile repositories. Established product policy keeping the framework core in technical English while allowing consumer projects to parametrize conversation and doc language in their `AGENTS.md`.

### Changed

- **Task Template Unification and DRY Reduction in Core Docs** (`PLAY-044`). Standardized task frontmatter and `<!-- AC:BEGIN -->` blocks across `pm-orchestrator/SKILL.md`, `.agents/STATE_MACHINE.md`, and `.agents/TEAM_PLAYBOOK.md`, removing duplicated inline worktree instructions in favor of `.agents/rules/git-workflow.md`.
- **Parallel Release Dependency Invariant** (`PLAY-043`). Relaxed mechanical dependency rule across `scripts/gate-qa.mjs`, `scripts/lib/task-inspection.mjs`, `.agents/STATE_MACHINE.md`, and `docs/BACKLOG.md` to accept dependencies in `ready` or `done`, allowing dependent tasks in the same release to start development and certify without artificial blockers.
- **Stack Sanitization and Decoupling** (`PLAY-043`, `PLAY-042`). Purged project bleed from React and Mobile stack packs (inlined currency formatters, removed fixed path assumptions, and decoupled mobile gesture hooks from private DOM elements). Aligned touch padding with rule `UX-006` (`pb-32` + `env(safe-area-inset-bottom)`) and font size tokens with `UX-011` (`text-xs`).

### Fixed

- **Automatic Consolidated Backlog Regeneration on Gate Transitions** (`PLAY-040`). `scripts/gate-qa.mjs` now automatically synchronizes `BACKLOG.md` upon state mutations (`start`, `submit`, `unblock`, and certification to `ready`) if `BACKLOG.md` exists, eliminating false rejections from pre-commit backlog hooks without manual sync interventions.
- **Mandatory Worktree Isolation on Foreign Uncommitted Changes** (`PLAY-038`). Expanded `GIT_RULES` in `scripts/lib/adapters.mjs`, `AGENTS.md`, and `.agents/TEAM_PLAYBOOK.md` to mandate immediate `git worktree` isolation whenever uncommitted changes (`A `, `M `) not created by the active session are observed in `git status --porcelain`, preventing multi-agent index collisions even when tasks lack a declared `claimed_by`.
- **Changelog Hygiene and Literal Hyphen Sanitization** (`PLAY-035`). Translated residual Spanish entries in section `2.0.1` and replaced literal em-dash characters with descriptive prose to ensure full compliance with the standard hyphen rule.
- **Subprocess Deprecation Warning Cleanliness**. Removed unnecessary shell invocation on `node` executable calls in `scripts/gate-qa.mjs`, preventing Node.js `DEP0190` warnings on Windows.

---

## [2.6.0] - 2026-10-21

`PLAY-026` · `PLAY-027` · `PLAY-028` · `PLAY-029` · `PLAY-030` · `PLAY-031` · `PLAY-032` · `PLAY-034`

### Added

- **Zero-Friction Onboarding CLI and Multi-Harness Adapters** (`PLAY-030`). New `scripts/init.mjs` wizard, exposed as `npx @gripm/playbook init`, `npm run init`, and the `sync-playbook.mjs init` subcommand. Detects the consumer stack from `package.json`, parametrizes `AGENTS.md` (project name, stack, language) only while it is still the base template, and generates thin harness adapters that point back to `AGENTS.md` as the canonical source: `.cursor/rules/*.mdc` for Cursor and `CLAUDE.md` for Claude Code. A hand-edited `AGENTS.md` is preserved even under `--force`. Writes the Gripm Board `.gripm/config.json` unless `--no-board`. New shared prompt helpers in `scripts/lib/terminal.mjs` (`promptText`, `promptConfirm`, `promptSelect`, `promptMultiSelect`) fall back to defaults without a TTY, so the wizard never blocks CI.
- **Anti-Self-Certification Gate and Actor Resolution** (`PLAY-028`). `scripts/gate-qa.mjs` now resolves the acting identity hierarchically (`--by`/`--as` flags, `GRIPM_ACTOR`/`QA_ACTOR`/`CLAIMED_BY` env vars, harness session vars, `human:<user>` fallback) and refuses to promote `review` -> `ready` when that actor matches the task's registered `claimed_by`, emitting an `anti-self-certification` diagnostic and preserving `review` on disk.
- **UX Signatures UX-014 and UX-015** (`PLAY-027`). The canonical rule catalog grows from 13 to 15 static UX signatures: `UX-014` flags em-dash and en-dash characters in JSX text nodes and UI/metadata attributes, enforcing the standard hyphen rule; `UX-015` flags viewport configurations that lock out pinch-to-zoom (`maximum-scale=1`, `user-scalable=no`, `user-scalable=0`, `userScalable: false`), violating WCAG 1.4.4.
- **Delivery Loop Diagram in README** (`PLAY-031`). Static ASCII diagram in the first fold that shows the lifecycle of a backlog item from `draft` to `done`, highlighting the blind QA gate as the critical step between `review` and `ready`. It has no external tooling dependency (vhs/ffmpeg/gif are not available on the machine), it is pure ASCII layout. It accompanies the "Hub Orchestrator + Sub-Agents" architecture diagram and precedes the operational decision matrix.
- **Blind QA and Anti-Self-Certification** (`PLAY-034`). `gate-qa.mjs` certifies items into `ready` through QA in a sub-agent with an isolated clean context, enforcing the state-machine L77 invariant (`ready` is immutable; a post-QA fix invalidates the certification and returns the item to `doing`). 10 ACs validated, findings reported under AC#10 (`npm run validate`, `lint:anti-slop`, `gate:review`, `check:all` are pending PO decisions). 16 `gate:qa` and `audit:ux` baseline invocations were replaced with the `node scripts/...` form.

### Changed

- **Modular Refactor of Core Scripts Under the 500 LOC Ceiling** (`PLAY-026`). `gate-qa.mjs`, `sync-playbook.mjs` and `validate-repo.mjs` were decomposed into high-cohesion submodules under `scripts/lib/` (`frontmatter.mjs`, `terminal.mjs`, `pyramid.mjs`, `task-inspection.mjs`, `provenance.mjs`, `sync-classifier.mjs`, `catalog-validator.mjs`, `doc-checks.mjs`), keeping 100% backward compatibility in the CLI and programmatic API. Runtime submodules required by `gate-qa.mjs` are registered in `.playbook-manifest.json` and `FALLBACK_CORE_FILES` so consumer installs receive a working dependency closure.
- **Editorial Refactoring and Technical English Standardization** (`PLAY-029`). Core governance documents, skills and templates were standardized to technical English. Skills renamed: `worldclass-product-designer` -> `product-designer`, `rigorous-qa-auditor` -> `qa-auditor`; consumers re-syncing will see the new directories, and the old ones are reported as orphans rather than deleted. `validate-repo.mjs` now accepts both the English pyramid labels and the legacy Spanish wording.
- **Board Mention in the README** (`PLAY-032`). A single optional-companion tip pointing to `gripm` as a visual board over the same `backlog/tasks/*.md` files; the README stays focused on the playbook itself.

---

## [2.5.0] - 2026-10-17

`PLAY-008` · `PLAY-009` · `PLAY-024` · `PLAY-025`

### Added

- **Architecture-First & Strict Modularity Governance (`< 1000 LOC`)** (`PLAY-024`). Stack and domain agnostic architectural rules across `AGENTS.md`, `.agents/TEAM_PLAYBOOK.md`, `principal-engineer`, `pm-orchestrator`, `rigorous-qa-auditor`, and `docs/sprints/SPRINT_SPEC_TEMPLATE.md`. Requires defining module boundaries and contracts before implementation when a subsystem lacks architecture, enforces strict layer separation (anti-God-File), and establishes a 1000-line ceiling per source file (healthy range: 150 - 500 LOC) while respecting PO sovereignty over technical debt vs. urgent delivery.
- **Mechanical File Line Budget Tool (`scripts/check-loc.mjs`)** (`PLAY-025`). Zero-dependency CLI and programmatic API (`checkLoc`, `parseArgs`) synced to consumer repositories via `.playbook-manifest.json`. Scans source directories (`.ts`, `.tsx`, `.js`, `.jsx`, `.mjs`, `.cjs`, `.vue`, `.svelte`, `.py`, `.go`, `.rs`, `.rb`, `.java`, `.kt`, `.cs`, `.php`, `.swift`), respects `.gitignore` and `.locignore`, and warns at `>= 500 LOC` and `> 1000 LOC`. Runs in **advisory mode by default (`exit 0`)** to give visibility of technical debt without blocking urgent value releases, reminding the team to track and prioritize refactoring in `backlog/tasks/` under PO sovereignty. Supports opt-in `--strict` (`exit 1`), `--max <N>`, `--warn <N>`, and `--format json`.
- **Canonical Package `exports` Map & Local Rule Catalog Validation** (`PLAY-008`). Added `"exports"` map to `package.json` (`"."`, `"./audit"`, `"./gate"`, `"./check-loc"`, `"./package.json"`, `"./scripts/*"`) so consumers can import `@gripm/playbook/audit`, `@gripm/playbook/gate`, and `@gripm/playbook/check-loc` via stable subpaths. Extended `scripts/validate-repo.mjs` (`checkLocalCatalog`) to validate local UX catalogs declared in `.uxaudit.json` against schema defects and canonical rule ID collisions, naming the collided canonical rule's title in `scripts/audit-ux-code.cjs`.
- **Canonical vs. Local Finding Separation & Partial Baseline Regeneration** (`PLAY-009`). Every finding in `scripts/audit-ux-code.cjs` now declares `origin: "canonical" | "local"` in JSON output, human output (`[canonical]` / `[local]`), and summary breakdowns (`summary.canonical`, `summary.local`). Added `--canonical-only` to scope `--strict` exit code evaluation exclusively to canonical playbook rules, and `--only canonical|local` (alongside `--rule <ID>`) to `--update-baseline` so partial baseline snapshots preserve existing review entries for rules outside the regenerated subset.

---

## [2.4.0] - 2026-10-17

`PLAY-019` · `PLAY-020` · `PLAY-021` · `PLAY-022` · `PLAY-023`

### Added

- **Autonomous Inter-Agent Coordination Protocol (IACP) & Dynamic Peer Discovery** (`PLAY-023`). Eliminates concurrent agent collisions on shared working trees. Task items in `backlog/tasks/` serve as the single source of truth for active claims via namespaced URI `claimed_by: "<provider>:<session_or_agent_id>"` (e.g. `antigravity:<id>`, `cursor:<id>`, `claude-code:<id>`, `human:<id>`) at transition T0 (`draft` ➔ `doing`). Newly invoked agents execute a synchronous Pre-Flight Concurrency Probe inspecting active `doing` items and git status, prohibiting destructive commands (`git restore .`, `git checkout .`, `git clean`) on dirty working trees. Intra-harness peers communicate directly via `send_message(Recipient: claimed_by)`, while cross-harness peers respect leases without futile RPCs and automatically isolate concurrent work in individual `git worktree` instances without human intermediary.
- **Subagent-Driven Development (SDD) with atomic TDD** (`PLAY-019`). Countermeasure against context fatigue in complex implementations. Decomposes tasks into hyper-atomic, self-contained steps executed by fresh subagents in isolated workspaces, sequentially supervised and verified before consolidation.
- **Packaging single source of truth** (`PLAY-020`). Mechanical consistency checks in `validate-repo.mjs` ensuring `.playbook-manifest.json` and fallback lists remain in strict parity with automated test coverage.

### Changed

- **100% stack and domain agnostic core** (`PLAY-021`). Eradicated financial and banking domain terminology (balances, liabilities, equity, payment APIs) from invariant definitions and contracts, replacing them with universal software engineering principles (capacity limits, rate limiting, unit normalization). Fixed task prefixes (`DEV-XXX`) replaced by canonical placeholders (`TASK-ID`).
- **Standard hyphen rule (Anti-Em-Dash)** (`PLAY-022`). Replaced artificial AI em-dash and en-dash characters with standard hyphens (` - `) across all documentation, templates, and specifications.

---

## [2.3.0] - 2026-10-12

`PLAY-010` · `PLAY-012` · `PLAY-013` · `PLAY-014` · `PLAY-015` · `PLAY-016` · `PLAY-017` · `PLAY-018`

### Added

- **An executable QA gate, so certification stops being a matter of prose.** A single agent asked to "act as the QA Auditor" can perform the role in the same turn that it writes the code: tick the acceptance criteria by inertia and promote the item to `ready` without running anything. `scripts/gate-qa.mjs` (`npm run gate:qa <PLAY-NNN>`) inspects the item on disk and runs the Verification Pyramid. **Exit code 0 is what satisfies the `review` → `ready` transition.** A step that cannot execute is reported `SKIPPED` and never counted as a pass; a pyramid where *nothing* ran fails the gate.
- **`gate:unblock`**, the executable T_unblock guard (`blocked` → `doing`/`draft`), so the rule has an entry point of its own instead of annotating a list that already failed.
- **`npm run gate:review`** and a CI step that runs it: every item in `review` must satisfy the gate on every push. A gate that only runs by hand is a gate that gets skipped.
- **`blocked` status with a mandatory `blocked_reason`**, plus `T_block`/`T_unblock` and a dependency gate that refuses certification while any declared dependency is not `done`. A task that cannot proceed is registered as blocked instead of inflating WIP in `doing`.
- **Multi-agent parallelism via `git worktree`.** `.git/HEAD` and the working tree are shared filesystem state: a cross-checkout silently switches another agent's branch while it writes, and its next commit lands on the wrong one. Each concurrent agent works in its own worktree - with the caveat that a worktree isolates the working tree, *not* the content, so overlapping edits still collide at merge time.
- **Engineering discipline (Ponytail):** diff mínimo viable, mandatory reuse before creating a helper or installing a package, blast-radius mapping before editing, and an honest closing statement of what was not tested.
- **Anti-slop rules for code, UI and copy:** comment hygiene, no chained type assertions, no module-level mocking to make a test green, a Purpose Test for visual decisions, a catalogue of default AI design clichés, and a veracity rule for copy. Design and copy skills updated alongside the engineering skill.
- **A Grilling Session is now required at refinement gate R1**, plus an opt-in `docs/DOMAIN_TEMPLATE.md` glossary convention.
- **`validate-repo` now fails when the core layer documents a script the manifest does not install**, and when `FALLBACK_CORE_FILES` drifts from the manifest. Both were silent: the first let skills instruct consumers to run a command that was never synced into their repo.

### Fixed

- **A test that passes for the wrong reason is now defined as a defect** (`CONTRIBUTING.md`), with the procedure to verify it: revert the fix, run the suite, observe a failure. This repo shipped a broken capability in two consecutive releases because its regression fixture never exercised the code it claimed to test, and the guide says how that is checked now - including the case where reverting *half* a fix proves nothing.

### Changed

- **`gate-qa.mjs` and `docs/DOMAIN_TEMPLATE.md` are installed by the sync.** Without this the QA skills documented a command that no consumer had: an agent told to run `npm run gate:qa` in a repo where nothing installed it would report a pass for something that never ran.

---

## [2.2.2] - 2026-10-09

### Added

- **Zero-network local sync (`--source` / `--from`) in `sync-playbook.mjs`.** The synchronizer now accepts a local playbook directory path via `--source <dir>` (or auto-detects if `--remote` points to a local directory), allowing offline testing and immediate synchronization between sibling repositories without hitting GitHub.

### Fixed

- **Smart orphan detection prevents false alarms on consumer repositories.** `findOrphanedFiles` now leverages `.playbook-lock.json` when available, only reporting files that were previously installed by the framework and removed from the active plan. Project-specific rules and application skills in `.agents/` are recognized and no longer misreported as orphaned framework files.

### Changed

- **State machine and Git governance harmonization.** Aligned `.agents/STATE_MACHINE.md` and `.agents/rules/git-workflow.md` with the canonical agile delivery lifecycle (`draft ➔ doing ➔ review ➔ ready ➔ done`) and consolidated single-task commit cadence.

---

## [2.2.1] - 2026-10-06

`DEV-188`

### Fixed

- **`unlessVisibleText` was inert for the most common button shape** (`DEV-188`). It counted only an element's *direct* text nodes and excluded nested elements, so `<button><Icon /><span>Guardar</span></button>` looked unlabelled and was reported. A control that shows "Guardar" to the user is not an unnamed control, and that markup is how labelled icon buttons are written in practice. Text rendered by descendants now counts, resolved bottom-up over the parse tree.

  This shipped broken in `2.1.0` alongside the capability. The regression suite was the reason it was not caught: its fixture only had the single-line `<span>` case, and that case never exercised the defect because `needsContent` filtered it first for an unrelated reason. `IconOnly.tsx` now carries all five labelled shapes - direct text, wrapped label, multiline icon+label, multiline wrapped label, and a labelled `div[role=button]` - plus the two unlabelled ones, and the assertion lists exactly which two lines may be reported.

- **A custom control was never covered** (`DEV-188`). `UX-010` matched `<button`, `<Button` and `motion.button`, so a `div[role=button]` or `span[role=button]` holding only an icon passed clean. ARIA buttons are a documented pattern and they were invisible to the rule. `role="button"` is now part of the signature.

---

## [2.2.0] - 2026-10-06

`PLAY-005`

### Added

- **The auditor exposes a programmatic API.** `audit-ux-code.cjs` exports `auditProject`, `loadCatalog`, `loadConfig`, `loadRules`, `buildUnits`, `lineMatches`, `hasVisibleText` and `fingerprint`, and the CLI is guarded by `require.main === module`. Importing the module no longer runs an audit. This exists because a project that needs its own signatures had exactly one option - fork the file - and a consumer's fork had grown to 779 lines of divergence.
- **`auditProject(options)`** returns `{ rulesVersion, srcDir, summary, findings, unreadable, absorbed }` and never prints or exits, so the consumer owns presentation. Options: `root`, `src`, `config`, `rules`, `useBaseline`.
- **Project-owned rule catalogs.** `.uxaudit.json` accepts a `rules` path; its rules run alongside the canonical ones and the canonical catalog stays untouched by the sync.
- **`onlyFile`**, the positive counterpart of `unlessFile`. A rule scoped by context - "`truncate` inside a dialog" - was not declarable before, because a file filter could only ever switch a rule off.

### Changed

- **`UX-NNN` is reserved for the canonical catalog.** A local rule using that pattern is rejected with an error rather than merged. One id has to mean one thing across every consumer: a project reading its own `UX-009` as "touch target" while the skill documents something else is exactly how a catalog stops being trustworthy. Local rules pick their own prefix.
- `--list-rules` reads the project config first, so local signatures show up alongside the canonical ones, labelled by origin.

### Fixed

- **`useBaseline: false` reported nothing.** `diffAgainstBaseline` returns the observations the snapshot does *not* cover - the ones worth reporting - and disabling the baseline handed the filter an empty set, which discarded every finding.

---

## [2.1.0] - 2026-10-06

`PLAY-001` · `PLAY-002` · `PLAY-003` · `PLAY-004` · `DEV-184` · `DEV-187`

### Added

- **The auditor now understands JSX nesting** (`PLAY-001`). This is the root cause behind two long-standing false-positive sources. `buildUnits` counted `<` openings against `>` closings as characters, so a self-closing `<Icon />` ended its parent's unit and `<button>` was separated from its own contents. A rule asking "what does this element contain" got an empty string, and the only way to answer it was to search the entire file - which made one `const Icon = () => null` turn every button in the file into an icon-only button. Units now track real nesting depth and expose three granularities:
  - `text` - the opening tag and its attributes. Signatures match here, so a finding points at the element that carries the problem instead of its wrapper.
  - `ownContent` - the element's own content, excluding descendants. This is how a rule asks "is *this* element the one rendering the value?".
  - `scopeText` - the element plus every descendant. This is how a rule asks "does this element contain that?".
- **`exclude` is implemented in the UX auditor** (`DEV-184`). The property was documented in the README but silently ignored by the runner. It resolves through a dependency-free glob supporting `**`, `*` and `?`. Each pattern matches both literally and at any depth, so `src/legacy/**` and `**/src/legacy/**` are equivalent. Excluded files are dropped before auditing.
- **Accepted-observation baseline** (`PLAY-003`). `audit-ux-baseline.json` records the observations a project has already reviewed, so the auditor can be adopted on a codebase that already carries hundreds of findings without either silencing the gate or producing a report nobody reads. `--update-baseline` rewrites the snapshot. **`ERROR` is never absorbed** - a severity that breaks the build cannot be switched off by a file. Occurrences are counted with multiplicity, so a fifth instance of something already accepted four times is reported.
- **`unlessVisibleText`** (`PLAY-002`). A new engine capability that asks whether an element renders visible text. No token list can express it: `<button><span>Guardar</span></button>` is accessible without a single `aria-*` attribute. The text is derived from parse offsets rather than stripped from the raw source, because `/<[^>]*>/g` cannot tell a tag terminator from the `>` of an arrow function and would leave `go()}` behind on `<button onClick={() => go()}>` - making an icon-only button look like it had a label.

### Fixed

- **One occurrence per file is gone** (`PLAY-002`). The engine carried `break; // one finding per rule per file keeps the report actionable`, which capped the report at one observation per rule per file. A consumer measured 49 reported findings against 487 actual - 90% of the signal hidden. It was also the reason the false positives went unnoticed: with the `break` in place, the minimal reproduction reported one false positive instead of two, because the scan stopped before the second case. The baseline replaces it as the noise-management mechanism.
- **`UX-010` no longer reports buttons that show a visible label** (`PLAY-002`). Its escapes were all attribute-based (`aria-label`, `title=`, `aria-labelledby`, `sr-only`), so a button whose child is visible text was still reported.
- **Parser robustness** (`PLAY-001`). Fragments (`<>`), unbalanced markup, self-closing roots, comparisons and generics inside attributes, and arrow functions in event handlers are all handled without crashing, hanging, or mis-attributing a signature. An unclosed element is closed at the nearest closing tag instead of swallowing the rest of the file.
- **`UX-006` rewritten from `needsContent` to `nearby`** (`PLAY-001`). The rule pairs a padded scroll container with a fixed bottom bar, which are two different elements; it only ever worked because `needsContent` was file-scoped.
- **`UX-004` and `UX-013` now declare `alsoContent`** (`PLAY-001`), so a finding points at the element rendering the value rather than at its wrapper.
- **Multi-line JSX was split at the wrong boundary** (`DEV-184`). `buildUnits` counted every `>` as a tag terminator, including the one in an arrow function (`=>`), which closed the logical unit early and pushed the escape hatch into the next unit where the rule could not see it.
- **Transition references pointed at transitions that do not exist** (`DEV-184`). `SPRINT_SPEC_TEMPLATE.md` and `TEAM_PLAYBOOK.md` referenced a `T6` and mislabelled `T1`-`T4`. Both are aligned with `STATE_MACHINE.md`, which is the source of truth.
- **This changelog had duplicate sections.** `[2.0.1]` declared `### Fixed` twice with the same bullet in both, and `[2.0.0]` appeared as two separate headings. Both are merged, and the `[Unreleased]` link no longer compares from `v2.0.0`.

### Changed

- **The backlog is a Backlog.md item pool, and GitHub Issues is only the intake channel** (`PLAY-001`..`PLAY-004`). `README.md` already instructed the PM Orchestrator to read backlog issues through GitHub MCP and `STATE_MACHINE.md` requires each release to cite backlog IDs, but no item pool existed - so unregistered work accumulated in this changelog instead. Items now live in `backlog/tasks/` in the same Backlog.md format `gripm` and `dev-board` use, with the `PLAY-` prefix. **The changelog records releases, never open work.**

### Removed

- **The `agentic-team-playbook` bin** (`PLAY-004`), a leftover from the rename that `DEV-179` performed everywhere else. **Breaking.** Anyone invoking the old binary name must switch to `npx @gripm/playbook sync` or the `playbook` / `gripm-playbook` binaries.

---

## [2.0.1] - 2026-10-05

### Added

- **Canonicity detection.** When there is no lockfile baseline, the sync now asks the upstream commit history whether a local file matches any published revision of that path. A file that turns out to be an older canonical revision is moved forward instead of being reported as a conflict, so the first sync after a hand install no longer flags every untouched file. Requests are bounded per run and both failure modes fail safe: an unreachable history protects the file rather than overwriting it.
- **`--adopt`** keeps every differing file, records it as the baseline, and touches nothing. `--no-history` skips the provenance lookup.
- **Orphan detection.** Framework files present under `.agents/` that are no longer part of the install plan - the usual symptom of a version that moved them - are reported. Nothing is deleted.
- **Tests for the sync layer**: the canonicity decision table, the provenance resolver against a stubbed GitHub, and orphan detection.

### Fixed

- **P0 stack skill sanitization**: Removed all residual references to test components and test fixtures (`People.tsx`, `SettingsPage.tsx`, `MeetingDetailModal`, `PermissionGate`, `SPEC-070`, `vibrant-gradient-primary`, `font-mono-data`, `Check-in QR`, `OrgContext`) from `react` and `mobile` stack skills.
- **Standard regional formatting**: Replaced invalid placeholder `'regional-locale'` with standard BCP-47 format (`es-ES`) in `recharts-reporting` and `forms-rhf-zod`.
- **A local customisation was protected exactly once.** The lockfile recorded the local hash of a protected file, so on the next run the file matched its own baseline and was overwritten without warning. Customizations are now recorded in a dedicated `customizations` list and stay protected until `--force`.

## [2.0.0] - 2026-10-04

### Added

- **`.agents/STATE_MACHINE.md`** - single source of truth for delivery statuses and transitions, with actors and guards.
  - Exactly four statuses: `doing`, `review`, `ready`, `done`.
  - The backlog is modelled as the *absence* of a status, not as one.
  - Refinement is documented as **gate R1**, an entry condition, not a state.
- **`docs/BACKLOG.md`** - item pool with a `Refined` flag and an item template.
- **`scripts/ux-rules.json`** - declarative rule catalog. Detection knowledge now lives in one place instead of inside the runner.
- **`scripts/validate-repo.mjs`** - consistency guardian: manifest ⇄ disk, rule catalog ⇄ skill documentation, core purity, relative links, skill frontmatter, status vocabulary.
- **`tests/`** - 13 tests over the rule engine, with positive and negative fixtures.
- **Stack packs** - optional `.agents/stacks/{react,mobile,pwa}`, installed on demand with `--stack <name>`.
- **`.playbook-manifest.json`** - declarative install manifest, so adding a file no longer requires a script change.
- **CI workflow** - runs `validate` + `test` on Node 20 and 22.
- **Issue and PR templates.**
- **`--list-rules`, `--format json`, `--rule <id>`, `--src`, `--config` and `--quiet` flags** for the UX auditor.

### Changed

- **`audit-ux-code.cjs` is now a generic engine.** Removed every hardcoded project reference (`YourApp`, `TransactionList.tsx`, `AccountManager.tsx`, `formatAmount`, `ReportsPage.tsx`, `Landing.tsx`).
- **Stack awareness by dependency.** Rules that need `date-fns` or `framer-motion` declare `requires.deps` and skip themselves when the library is absent.
- **`sync-playbook.mjs` is non-destructive.** Local modifications are detected through `.playbook-lock.json` and reported as `[Protected]` instead of being silently overwritten.
- **Sync pins a git ref** (latest release tag) instead of tracking a moving branch.
- **Sync retries with backoff and timeout**, and backs up overwritten files under `.playbook-backups/`.
- **Sprint spec template** rewritten to the canonical vocabulary, with an acceptance-criteria table, the refinement gate, and the previously missing **Release Management** section.
- **Core skills neutralised.** Removed all references to a specific product, backend and financial domain from `pm-orchestrator`, `principal-engineer`, `rigorous-qa-auditor`, `market-researcher` and `worldclass-product-designer`.

### Fixed

- The README claimed the sync preserved local files; it now states exactly what is preserved.
- `audit-ux-code.cjs` crashed with `ENOENT: scandir '.../src'` on any project without a JavaScript source directory. It now reports and exits 0.
- The auditor excluded `src/components/ui/`, which silenced most findings in shadcn/Radix projects.
- The `errors.length > 0` exit branch was unreachable: no rule ever emitted `ERROR`. `UX-001` and `UX-005` now do.
- **Signature drift.** `UX-006`, `UX-007` and `UX-008` meant different things in the skill documentation than in the script. The catalog is now canonical, IDs are frozen, and `validate-repo` fails on drift.
- `UX-006` (fixed bottom UI occlusion) and `UX-008` (micro-Jank) were documented but **had no implementation at all**. Both are now detected.
- **Multi-line JSX produced false positives.** An escape hatch such as `inputMode="decimal"` on the line below `type="number"` was invisible to line-based matching. The engine now groups lines into logical JSX units.
- The template's QA section demanded browser sub-agents, directly contradicting the anti-browser rule in `AGENTS.md`.
- Broken relative link `file:///.agents/TEAM_PLAYBOOK.md` in `AGENTS.md`.
- A dangling link to `SPEC-076-dashboard-improvements.md` in the `recharts-reporting` skill.
- `npm run check:all` was mandated by `pm-orchestrator` but did not exist.

### Removed

- Duplicated git policy between `AGENTS.md` and `.agents/rules/git-workflow.md`. `AGENTS.md` now links to the rule file; the duplicate is gone.
- The README claimed the sync preserved local files; it only ever preserved `AGENTS.md`.

### Packaging

- Configured for npm publication under `@gripm/playbook` supporting `npx @gripm/playbook sync`.

[Unreleased]: https://github.com/pablojavierrodriguez/gripm-playbook/compare/v2.9.1...HEAD
[2.9.1]: https://github.com/pablojavierrodriguez/gripm-playbook/compare/v2.9.0...v2.9.1
[2.9.0]: https://github.com/pablojavierrodriguez/gripm-playbook/compare/v2.8.0...v2.9.0
[2.8.0]: https://github.com/pablojavierrodriguez/gripm-playbook/releases/tag/v2.8.0
[2.7.0]: https://github.com/pablojavierrodriguez/gripm-playbook/releases/tag/v2.7.0
[2.6.0]: https://github.com/pablojavierrodriguez/gripm-playbook/releases/tag/v2.6.0
[2.5.0]: https://github.com/pablojavierrodriguez/gripm-playbook/releases/tag/v2.5.0
[2.4.0]: https://github.com/pablojavierrodriguez/gripm-playbook/releases/tag/v2.4.0
[2.3.0]: https://github.com/pablojavierrodriguez/gripm-playbook/releases/tag/v2.3.0
[2.2.2]: https://github.com/pablojavierrodriguez/gripm-playbook/releases/tag/v2.2.2
[2.2.1]: https://github.com/pablojavierrodriguez/gripm-playbook/releases/tag/v2.2.1
[2.2.0]: https://github.com/pablojavierrodriguez/gripm-playbook/releases/tag/v2.2.0
[2.1.0]: https://github.com/pablojavierrodriguez/gripm-playbook/releases/tag/v2.1.0
[2.0.1]: https://github.com/pablojavierrodriguez/gripm-playbook/releases/tag/v2.0.1
[2.0.0]: https://github.com/pablojavierrodriguez/gripm-playbook/releases/tag/v2.0.0