---
id: PLAY-121
title: "Add playbook hooks install for zero-token Git and Claude Code enforcement"
status: done
releasedAt: "v3.4.0"
claimed_by: "antigravity:35bf2ca6-601a-4b85-9298-23f9fac351c5"
created_date: '2026-12-26'
updated_date: '2026-12-26'
labels:
  - "cli"
  - "hooks"
  - "unhobble"
  - "deterministic-control"
dependencies: []
priority: high
type: feature
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
### Problem Statement
Relying on prose rules in `AGENTS.md` to remind coding agents to run `verify` or `check-loc` consumes context tokens on every turn and still relies on model compliance. Native harness and Git hooks provide zero-token deterministic enforcement: zero overhead when the agent writes clean code, and immediate mechanical feedback when a gate fails.

### Bounded Scope & PO Decisions (Gate R1)
- Add a `hooks` subcommand to the `playbook` CLI (`playbook hooks install`, `playbook hooks status`, `playbook hooks uninstall`) supporting `--target git|claude|all` (default `all`), `--dry-run`, and `--strict`.
- **Git target:** Non-destructively installs managed hook blocks (delimited by `# gripm-playbook:begin` / `# gripm-playbook:end`) into `.git/hooks/pre-push` (or `.husky/pre-push` when Husky is detected) running the local `playbook verify --strict` (or `npx -y @gripm/playbook verify --strict` fallback). Preserves any existing user hook content and removes only the managed block on `uninstall`.
- **Claude Code target:** Non-destructively merges deterministic `Stop` and `TaskCompleted` hook entries into `.claude/settings.json` (preserving all existing user settings and unrelated hooks) and cleanly removes only Gripm-managed entries on `uninstall`.
- **Backwards compatibility:** 100% additive. Existing `init`, `sync`, `verify`, and `package.json` scripts remain unchanged.
- Keep all new and modified modules strictly under 500 LOC.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria

<!-- AC:BEGIN -->
- [x] #1 `playbook hooks install --target all` (plus `git` and `claude` targets) installs managed hook entries non-destructively while preserving existing user hook scripts and `.claude/settings.json` keys.
- [x] #2 `playbook hooks install --dry-run` previews planned changes without writing to disk, and `playbook hooks status` reports installation state cleanly (with `--json` support).
- [x] #3 `playbook hooks uninstall` removes only Gripm-managed hook blocks/entries without deleting user hooks or unrelated `.claude/settings.json` entries.
- [x] #4 `playbook hooks install` is idempotent (running twice produces no duplicate blocks or duplicate JSON hook entries) and works across temp repos with `.git/hooks/` and `.husky/`.
- [x] #5 Headless tests cover install, idempotency, dry-run, status, uninstall, and non-destructive merge; all files stay under 500 LOC and full test suite + strict repo audit pass.
<!-- AC:END -->
