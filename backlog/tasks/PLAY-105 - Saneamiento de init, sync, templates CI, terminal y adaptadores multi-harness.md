---
id: PLAY-105
title: "Saneamiento de init, sync, templates CI, terminal y adaptadores multi-harness"
status: done
created_date: '2026-12-02'
updated_date: '2026-12-20'
labels:
  - "init"
  - "sync"
  - "adapters"
  - "ci-template"
dependencies:
  - "PLAY-078"
  - "PLAY-079"
  - "PLAY-095"
priority: medium
type: bug
milestone: "v3.0.0"
claimed_by: "antigravity:pe-play-105"
releasedAt: "v3.0.0"
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
### Problem Statement
1. **`init --yes` in `lite` tier creates `backlog/tasks/` and `.gripm/config.json`:** `scripts/init.mjs` defaults `board` to `true` even when `tier` resolves to standalone `lite` (PO approved Option A: default `board` to `false` in standalone `lite` unless `--board` or `--tier standard|strict` is passed).
2. **Duplicate `.agents/agents/*.md` writes in `init`:** `runPlaybookSync()` and `writeAdapters()` both write `.agents/agents/*.md` back-to-back.
3. **Accidental 6-space indentation in `.claude/agents/market-researcher.md`:** `scripts/lib/harness-templates.mjs` L250 turns `${researchOutput}` into a Markdown code block.
4. **Incomplete `pruneLegacyScripts()`:** `scripts/lib/sync-classifier.mjs` omits `scripts/extract-release-notes.mjs`, `scripts/lib/physical-hit-test.mjs`, `scripts/lib/antigravity-plugin.mjs`, and `scripts/lib/diff-verify.mjs`.
5. **Broken Zero-Clutter CI template:** `templates/ci-release-template.yml` L57 calls `node scripts/extract-release-notes.mjs`, which does not exist in Zero-Clutter consumer repos.
6. **Stale `--preset` flag documented for `sync`:** `README.md` L199 lists `--preset <name>` on `sync`, which fails with `Unknown option: --preset`.
7. **`FORCE_COLOR=0` enables ANSI colors:** `scripts/lib/terminal.mjs` L13 checks `Boolean(process.env.FORCE_COLOR)` which is `true` for `"0"`.
8. **Document `.claude-plugin/` distribution (PO Option A):** Keep `.claude-plugin/` and `.claude/` out of `package.json -> files` (distributed via GitHub Marketplace) and document it clearly in `README.md`.

### Bounded Scope
- Fix all items above across `scripts/init.mjs`, `scripts/lib/init-writers.mjs`, `scripts/lib/harness-templates.mjs`, `scripts/lib/sync-classifier.mjs`, `scripts/lib/terminal.mjs`, `templates/ci-release-template.yml`, and `README.md`.
- Update tests in `tests/tiers-adapters.test.mjs`, `tests/sync.test.mjs`, `tests/e2e-delivery.test.mjs`, and `tests/package-portability.test.mjs`.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria

<!-- AC:BEGIN -->
- [x] #1 `scripts/init.mjs` defaults `board` to `false` in standalone `lite` tier (no `backlog/tasks/` or `.gripm/config.json` unless `--board` or `--tier standard|strict` is used) and avoids writing `.agents/agents/*.md` twice during `init`.
- [x] #2 `scripts/lib/harness-templates.mjs` renders `.claude/agents/market-researcher.md` without the 6-space code-block indentation before `${researchOutput}`.
- [x] #3 `pruneLegacyScripts()` in `scripts/lib/sync-classifier.mjs` covers all canonical framework scripts including `extract-release-notes.mjs`, `physical-hit-test.mjs`, `antigravity-plugin.mjs`, and `diff-verify.mjs`.
- [x] #4 `templates/ci-release-template.yml` invokes `npx -y @gripm/playbook extract-notes` instead of `node scripts/extract-release-notes.mjs`, and `scripts/lib/terminal.mjs` disables ANSI color when `FORCE_COLOR=0`.
- [x] #5 `README.md` removes `--preset` from `sync` flags, documents `lite` `init --yes` behavior and GitHub-based `.claude-plugin/` distribution, and targeted tests (`tests/tiers-adapters.test.mjs`, `tests/sync.test.mjs`, `tests/e2e-delivery.test.mjs`, `tests/package-portability.test.mjs`) pass with exit 0.
<!-- AC:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Fix `init.mjs` (`board` default in `lite` + eliminate duplicate `.agents/agents/*.md` write in `writeAdapters`).
2. Fix indentation in `scripts/lib/harness-templates.mjs`, `FORCE_COLOR=0` in `scripts/lib/terminal.mjs`, and `pruneLegacyScripts()` in `scripts/lib/sync-classifier.mjs`.
3. Update `templates/ci-release-template.yml` and `README.md`.
4. Update `F14-5` in `tests/e2e-delivery.test.mjs` (to pass `--board` or `--tier standard`) and add regression tests across `tests/tiers-adapters.test.mjs`, `tests/sync.test.mjs`, and `tests/package-portability.test.mjs`.
<!-- SECTION:PLAN:END -->
