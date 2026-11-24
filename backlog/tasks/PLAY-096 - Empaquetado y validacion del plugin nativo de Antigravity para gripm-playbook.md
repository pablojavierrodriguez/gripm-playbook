---
id: PLAY-096
title: "Empaquetado y validacion del plugin nativo de Antigravity para @gripm/playbook (.antigravity-plugin)"
status: ready
created_date: '2026-11-24'
updated_date: '2026-11-24'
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
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
### Problem Statement
`@gripm/playbook` already ships `.claude-plugin/plugin.json` and root `skills/` for `skills.sh`, but Antigravity users still need manual CLI setup (`npx @gripm/playbook init`). Without a native Antigravity plugin bundle (`plugin.json` / `.antigravity-plugin/plugin.json`, `agents/`, `skills/`, lean `rules/AGENTS.md`, `assets/logo.svg`), Gripm Playbook cannot be installed in one step via `agy plugin install` or discovered in the Antigravity Marketplace.

### Bounded Scope & Decisions (Gate R1)
- **In-Scope:**
  - Ship native Antigravity plugin packaging that coexists cleanly with `.claude-plugin/` without forking `.agents/` sources:
    - `.antigravity-plugin/plugin.json` (plus staged/distributable plugin root if needed by `agy plugin install` and tarball distribution; verify exact `agy plugin validate --strict` behavior during implementation).
    - Manifest fields strictly matching the official Antigravity schema (no unknown top-level keys): `name: "gripm-playbook"`, `displayName: "Gripm Playbook"`, `version` (strict parity with `package.json`), `description`, `logo: "assets/logo.svg"`, `author`, `homepage`, `repository`, and exactly 3 concise `suggestedPrompts`.
    - `assets/logo.svg`: square high-contrast SVG (>= 128x128 viewBox, transparent background, ~10% margin, readable on light and dark themes).
    - Lean plugin router `rules/AGENTS.md` (< 2 KB, zero frontmatter, zero em/en-dashes) that activates progressive disclosure and Standalone `lite` behavior by default so enabling the plugin globally never pollutes unrelated repositories or burns the 20,000-token global rules budget.
    - Reuse root `skills/` mirror (`PLAY-074`) and rendered Antigravity `agents/*.md` (`PLAY-095`) as a synchronized build/sync artifact (`npm run plugin:sync` or integrated into `skills:sync`).
  - Extend `scripts/validate-repo.mjs` (`checkManifest()` / plugin validator) to enforce:
    - Exact version parity across `package.json`, `.playbook-manifest.json`, `.claude-plugin/plugin.json`, `.claude-plugin/marketplace.json`, and `.antigravity-plugin/plugin.json`.
    - Only allowed top-level keys in Antigravity `plugin.json`, `suggestedPrompts.length <= 3`, relative `logo` path existing on disk, `rules/AGENTS.md` <= 2 KB, and byte/schema parity of bundled `agents/` and `skills/`.
    - Optional verification command using `agy plugin validate --strict` when `agy` CLI is available locally.
  - Update `package.json` `files`, `README.md`, and `llms.txt` with 1-step `agy plugin install` documentation.
- **Out-of-Scope:**
  - Bundling `@gripm/board` MCP server inside Playbook plugin (kept decoupled per DEV-250; Board ships its own sibling `gripm` plugin in `DEV-380`).
  - `hooks.json` (deferred to `PLAY-097`).
  - `sidecars/sidecar.json` (not needed for Playbook).

### Technical Blast Radius
- `.antigravity-plugin/plugin.json`
- `assets/logo.svg`
- `rules/AGENTS.md` (or plugin staging output)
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
- [x] #1 Valid Antigravity plugin manifest (`.antigravity-plugin/plugin.json`) exists with only supported top-level schema fields (`name`, `displayName`, `version`, `description`, `logo`, `suggestedPrompts`, `author`, `homepage`, `repository`), `assets/logo.svg` exists, and `suggestedPrompts` contains 3 actionable starter prompts.
- [x] #2 Plugin ships a lean `rules/AGENTS.md` (< 2 KB, plain Markdown without frontmatter) that defaults to Standalone `lite` mode and progressive disclosure without imposing `backlog/tasks/` on non-Gripm repositories.
- [x] #3 Bundled `agents/*.md` (from `PLAY-095`) and `skills/` stay synchronized from canonical `.agents/` sources via script (zero manual forks), coexisting cleanly with `.claude-plugin/`.
- [x] #4 `scripts/validate-repo.mjs` validates Antigravity plugin schema, version parity with `package.json`, `rules/AGENTS.md` size cap, `logo` existence, and zero em/en-dashes; when `agy` CLI is installed locally, `agy plugin validate --strict` exits 0.
- [x] #5 Unit tests in `tests/commands-plugin.test.mjs` and `tests/validate-repo.test.mjs` cover valid manifests, unknown field / version drift / oversized rule failures, and `npm run check:all` exits 0.
<!-- AC:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Design `scripts/lib/antigravity-plugin.mjs` (< 300 LOC) defining the Antigravity `plugin.json` allowlist validator, lean `rules/AGENTS.md` generator (< 2 KB), and staging/parity checker for `agents/`, `skills/`, `rules/AGENTS.md`, and `assets/logo.svg`.
2. Create `assets/logo.svg` (clean geometric Gripm Playbook mark, square viewBox, transparent background, 10% padding, high contrast for light/dark themes) and `.antigravity-plugin/plugin.json` matching `package.json` version.
3. Wire plugin staging/sync into `scripts/sync-root-skills.mjs` (or a dedicated `npm run plugin:sync` script) so `agents/`, `skills/`, and `rules/AGENTS.md` are always deterministically derived from `.agents/`.
4. Integrate Antigravity plugin checks and version parity into `scripts/validate-repo.mjs` (`checkManifest` + plugin check).
5. Update `package.json` `files`, `README.md`, and `llms.txt` to document `agy plugin install`.
6. Add negative and positive tests in `tests/commands-plugin.test.mjs` and `tests/validate-repo.test.mjs`, validate with `agy plugin validate --strict` locally if available, and run `npm run check:all`.
<!-- SECTION:PLAN:END -->
