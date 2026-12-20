---
id: PLAY-100
title: "Eliminar duplicacion de rules/AGENTS.md en plugin Antigravity y aislar cache npm en tests"
status: done
created_date: '2026-11-26'
updated_date: '2026-12-20'
labels:
  - "antigravity"
  - "plugin"
  - "packaging"
  - "tests"
dependencies:
  - "PLAY-096"
priority: high
type: bug
milestone: "v3.0.0"
claimed_by: "antigravity:pe-playbook"
releasedAt: "v3.0.0"
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
### Problem Statement
1. **Global `rules/AGENTS.md` Duplication & Context Collision:** Shipping `rules/AGENTS.md` inside the native Antigravity plugin (`~/.gemini/config/plugins/gripm-playbook/rules/AGENTS.md`) injects an always-on global `<RULE>` block into every Antigravity session across all workspaces. When a repository already versions its own `AGENTS.md` (via `npx @gripm/playbook init` or dogfooding in `gripm` / `gripm-playbook`), the model receives two competing `AGENTS.md` rule blocks simultaneously, duplicating router instructions and risking Standalone `lite` vs. Tracked Mode ambiguity.
2. **Windows / Sandbox `npm pack` Cache `EPERM` in Test Suite:** `tests/validate-repo.test.mjs` runs `npm pack --dry-run --json` using the default host npm cache (`%LOCALAPPDATA%\npm-cache`), triggering `EPERM` failures in restricted Windows / sandbox environments.

### Bounded Scope & Decisions (Option A - PO Approved)
- **In-Scope:**
  - **Eliminate `rules/AGENTS.md` from `@gripm/playbook` Antigravity Plugin (Option A):**
    - Delete `rules/AGENTS.md` and the `rules/` directory from the repository root, and remove `"rules"` from `"files"` in `package.json`.
    - Refactor `scripts/lib/antigravity-plugin.mjs` so `syncAntigravityPlugin` stops generating `rules/AGENTS.md` and self-heals legacy trees by removing `rules/AGENTS.md` (and empty `rules/`) when `dryRun` is `false`.
    - Enforce in `checkAntigravityPluginParity` / `validateAntigravityPlugin` that `rules/AGENTS.md` must **not** exist (`rules/AGENTS.md must not exist; rely on skills/ and agents/ progressive disclosure to prevent global AGENTS.md collisions across workspaces`).
    - Update `scripts/sync-root-skills.mjs` `--plugin` CLI output to report `skills/` and `agents/` parity without referencing `rules/AGENTS.md`.
  - **Clarify Global Plugin vs. Per-Repository `init`:**
    - Update `README.md`, `llms.txt`, and `docs/ANTIGRAVITY_MARKETPLACE.md` removing `rules/AGENTS.md` references and explaining when to use the global Antigravity plugin (automatic Standalone `lite` skills and native role subagents with zero repo files) versus `npx @gripm/playbook init` (versioning `.agents/`, Tracked Mode `backlog/tasks/`, or multi-IDE adapters in Git).
    - Align `PLAY-096` notes/description to record that `rules/AGENTS.md` was superseded in `PLAY-100` (Option A) while preserving `PLAY-096` in `status: ready`.
  - **Isolate `npm_config_cache` in `tests/validate-repo.test.mjs`:**
    - Pass a temporary `npm_config_cache` directory (`os.tmpdir()`) to `npm pack --dry-run --json` and clean it up in `finally`, updating `pkg.files` assertions to `['plugin.json', 'agents', 'assets', 'hooks', 'hooks.json']` and `!pkg.files.includes('rules')`.
  - **Self-Healing Plugin Sync (`--root`):**
    - `node scripts/sync-root-skills.mjs --plugin --root <pluginDir>` removes legacy `rules/AGENTS.md` (and empty `rules/`) and synchronizes `skills/` and `agents/` in any installed plugin directory.

- **Out-of-Scope:**
  - Changes to `@gripm/board` (`gripm` repository or `gripm` plugin).
  - Modifying `.agents/rules/git-workflow.md` (per-repository governance rule installed by `init`).

### Technical Blast Radius
- `rules/AGENTS.md` (deleted)
- `package.json`
- `scripts/lib/antigravity-plugin.mjs`
- `scripts/sync-root-skills.mjs`
- `README.md`
- `llms.txt`
- `docs/ANTIGRAVITY_MARKETPLACE.md`
- `tests/commands-plugin.test.mjs`
- `tests/validate-repo.test.mjs`
- `backlog/tasks/PLAY-096 - Empaquetado y validacion del plugin nativo de Antigravity para gripm-playbook.md`
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria

<!-- AC:BEGIN -->
- [x] #1 `rules/AGENTS.md` and `rules/` are removed from the repository root, `"rules"` is removed from `package.json` `files`, and `npm pack --dry-run --json` excludes `rules/`.
- [x] #2 `syncAntigravityPlugin` in `scripts/lib/antigravity-plugin.mjs` no longer generates `rules/AGENTS.md`, self-heals existing `rules/AGENTS.md` (and empty `rules/`) when `dryRun` is `false`, and `checkAntigravityPluginParity` / `validateAntigravityPlugin` fail if `rules/AGENTS.md` exists.
- [x] #3 `scripts/sync-root-skills.mjs`, `README.md`, `llms.txt`, and `docs/ANTIGRAVITY_MARKETPLACE.md` remove `rules/AGENTS.md` references and clearly document Global Antigravity Plugin vs. Per-Repository `npx @gripm/playbook init` without unicode em-dashes or en-dashes.
- [x] #4 `tests/validate-repo.test.mjs` isolates `npm_config_cache` in `os.tmpdir()` during `npm pack --dry-run --json` (eliminating Windows/sandbox `EPERM`), and `tests/commands-plugin.test.mjs` verifies Option A self-healing and stray `rules/AGENTS.md` rejection.
- [x] #5 `PLAY-096` documentation is aligned with Option A (remaining in `status: ready`), and `npm run plugin:sync -- --check`, `npm run check:all`, and `npm run audit:repo -- --strict` all exit 0.
<!-- AC:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Register `PLAY-100`, transition it to `doing`, and annotate `PLAY-096` with the Option A architectural update.
2. Delete `rules/AGENTS.md` and `rules/`, remove `"rules"` from `package.json`, and refactor `scripts/lib/antigravity-plugin.mjs` + `scripts/sync-root-skills.mjs` for Option A self-healing and validation.
3. Update `README.md`, `llms.txt`, and `docs/ANTIGRAVITY_MARKETPLACE.md` to remove `rules/AGENTS.md` references and document Global Plugin vs. Per-Repository `init`.
4. Update `tests/validate-repo.test.mjs` (isolated `npm_config_cache` + `pkg.files` checks) and `tests/commands-plugin.test.mjs` (Option A parity, self-healing, and stray `rules/AGENTS.md` failure).
5. Clean and synchronize `C:\Users\Pablo\.gemini\config\plugins\gripm-playbook`, check off ACs, run full headless verification, and submit `PLAY-100` to `review`.
<!-- SECTION:PLAN:END -->
