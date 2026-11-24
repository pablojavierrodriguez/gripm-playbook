# Antigravity Marketplace Readiness Checklist

This document tracks the submission and validation checklist for publishing `@gripm/playbook` as a native Antigravity plugin.

## 1. Public Repository Hygiene

- [x] **License & Attribution:** MIT `LICENSE` at repository root and valid `author`, `homepage`, and `repository` fields in `package.json` and `.antigravity-plugin/plugin.json`.
- [x] **No Secrets or Local Artifacts:** Zero `.env` files, tokens, or temporary caches committed; `.tmp-npm-cache` and local scratch files excluded.
- [x] **Manifest & Assets:**
  - `.antigravity-plugin/plugin.json` matches `package.json` SemVer (`3.0.0`) and declares `logo: "assets/logo.svg"`.
  - `rules/AGENTS.md` is plain Markdown without YAML frontmatter, under 2048 bytes, and defaults to Standalone `lite` mode.
  - `agents/*.md` matches `scripts/lib/antigravity-agents.mjs` (`npm run plugin:sync -- --check`).
- [x] **Opt-in Lifecycle Hooks:**
  - Root `hooks.json` (never nested in `hooks/hooks.json`) ships with `"enabled": false` on every hook group so zero hooks fire without explicit user opt-in.
  - Zero blocking `PostToolUse` test/lint runners and zero `Stop` hooks.
  - All handlers are portable Node `.mjs` scripts (`node ./hooks/*.mjs`) with zero external dependencies and < 100 ms execution.
- [x] **Copy Hygiene:** Zero Unicode em-dash or en-dash characters across manifests, rules, hooks, and documentation.

## 2. Strict Validation Commands

Run the full verification suite before tagging or submitting to the Antigravity Marketplace:

```bash
npm run check:all
npm run plugin:sync -- --check
agy plugin validate --strict
```

## 3. Starter Prompts (3)

Declared in `.antigravity-plugin/plugin.json` (`suggestedPrompts`):

1. `"Review my current git diff with qa-auditor and run the verification pyramid"`
2. `"Implement this feature using principal-engineer in Standalone lite mode"`
3. `"Audit this repository for UX, modularity (< 1000 LOC), and codebase health"`
