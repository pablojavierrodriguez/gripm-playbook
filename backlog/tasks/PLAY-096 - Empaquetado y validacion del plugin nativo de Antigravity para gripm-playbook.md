---
id: PLAY-096
title: "Empaquetado y validacion del plugin nativo de Antigravity para @gripm/playbook (.antigravity-plugin)"
status: done
created_date: '2026-11-24'
updated_date: '2026-12-20'
labels:
  - "antigravity"
  - "plugin"
  - "marketplace"
  - "distribution"
  - "epic-antigravity-plugin"
dependencies:
  - "PLAY-095"
priority: high
type: feature
milestone: "v3.1.0"
releasedAt: "v3.0.0"
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
### Problem Statement
`@gripm/playbook` already ships `.claude-plugin/plugin.json` and root `skills/` for `skills.sh`, but Antigravity users still need manual CLI setup (`npx @gripm/playbook init`). Without a native Antigravity plugin bundle (`plugin.json`, `agents/`, `skills/`, `assets/logo.svg`), Gripm Playbook cannot be installed in one step via `agy plugin install` or discovered in the Antigravity Marketplace.

### Bounded Scope & Decisions (Gate R1 + Option A Alignment in PLAY-100)
- **In-Scope:**
  - Ship native Antigravity plugin packaging that coexists cleanly with `.claude-plugin/` without forking `.agents/` sources:
    - Root `plugin.json` compatible with `agy plugin install`, `agy plugin validate`, and npm tarball distribution.
    - Manifest fields strictly matching the official Antigravity schema (no unknown top-level keys): `name: "gripm-playbook"`, `displayName: "Gripm Playbook"`, `version` (strict parity with `package.json`), `description`, `logo: "assets/logo.svg"`, `author`, `homepage`, `repository`, and exactly 3 concise `suggestedPrompts`.
    - `assets/logo.svg`: square high-contrast SVG (>= 128x128 viewBox, transparent background, ~10% margin, readable on light and dark themes).
    - **Architecture Note (Updated in `PLAY-100` - Option A):** Global `rules/AGENTS.md` was removed in `PLAY-100` in favor of pure progressive disclosure via `skills/` and `agents/*.md` (`lite` tier), preventing always-on `<RULE>` duplication and collisions with repository `AGENTS.md` files across workspaces.
    - Reuse root `skills/` mirror (`PLAY-074`) and rendered Antigravity `agents/*.md` (`PLAY-095`) as a synchronized build/sync artifact (`npm run plugin:sync`).
  - Extend `scripts/validate-repo.mjs` (`checkManifest()` / plugin validator) to enforce:
    - Exact version parity across `package.json`, `.playbook-manifest.json`, `.claude-plugin/plugin.json`, `.claude-plugin/marketplace.json`, and `plugin.json`.
    - Only allowed top-level keys in Antigravity `plugin.json`, `suggestedPrompts.length <= 3`, relative `logo` path existing on disk, absence of `rules/AGENTS.md` (`PLAY-100`), and byte/schema parity of bundled `agents/` and `skills/`.
    - Optional verification command using `agy plugin validate` when `agy` CLI is available locally.
  - Update `package.json` `files`, `README.md`, and `llms.txt` with 1-step `agy plugin install` documentation.
- **Out-of-Scope:**
  - Bundling `@gripm/board` MCP server inside Playbook plugin (kept decoupled per DEV-250; Board ships its own sibling `gripm` plugin in `DEV-380`).
  - `hooks.json` (delivered separately in `PLAY-097`).
  - `sidecars/sidecar.json` (not needed for Playbook).

### Technical Blast Radius
- `plugin.json`
- `assets/logo.svg`
- `scripts/lib/antigravity-plugin.mjs`
- `scripts/sync-root-skills.mjs`
- `scripts/validate-repo.mjs`
- `package.json`
- `README.md`
- `llms.txt`
- `tests/commands-plugin.test.mjs`
- `tests/validate-repo.test.mjs`
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria

<!-- AC:BEGIN -->
- [x] #1 Valid Antigravity plugin manifest (`plugin.json`) exists with only supported top-level schema fields (`name`, `displayName`, `version`, `description`, `logo`, `suggestedPrompts`, `author`, `homepage`, `repository`), `assets/logo.svg` exists, and `suggestedPrompts` contains 3 actionable starter prompts.
- [x] #2 [Superseded in PLAY-100 - Option A] Plugin defaults to Standalone `lite` mode and progressive disclosure via `skills/` and `agents/*.md` without shipping a global `rules/AGENTS.md` or imposing `backlog/tasks/` on non-Gripm repositories.
- [x] #3 Bundled `agents/*.md` (from `PLAY-095`) and `skills/` stay synchronized from canonical `.agents/` sources via script (zero manual forks), coexisting cleanly with `.claude-plugin/`.
- [x] #4 `scripts/validate-repo.mjs` validates Antigravity plugin schema, version parity with `package.json`, absence of `rules/AGENTS.md` (updated in `PLAY-100`), `logo` existence, and zero em/en-dashes; when `agy` CLI is installed locally, `agy plugin validate` exits 0.
- [x] #5 Unit tests in `tests/commands-plugin.test.mjs` and `tests/validate-repo.test.mjs` cover valid manifests, unknown field / version drift / stray rule failures, and `npm run check:all` exits 0.
<!-- AC:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Design `scripts/lib/antigravity-plugin.mjs` defining the Antigravity `plugin.json` allowlist validator and parity checker for `agents/`, `skills/`, and `assets/logo.svg` (with `rules/AGENTS.md` later removed in `PLAY-100`).
2. Create `assets/logo.svg` (clean geometric Gripm Playbook mark, square viewBox, transparent background, 10% padding, high contrast for light/dark themes) and root `plugin.json` matching `package.json` version.
3. Wire plugin staging/sync into `scripts/sync-root-skills.mjs` (`npm run plugin:sync`) so `agents/` and `skills/` are always deterministically derived from `.agents/`.
4. Integrate Antigravity plugin checks and version parity into `scripts/validate-repo.mjs` (`checkManifest` + plugin check).
5. Update `package.json` `files`, `README.md`, and `llms.txt` to document `agy plugin install`.
6. Add negative and positive tests in `tests/commands-plugin.test.mjs` and `tests/validate-repo.test.mjs`, validate with `agy plugin validate` locally if available, and run `npm run check:all`.
<!-- SECTION:PLAN:END -->
