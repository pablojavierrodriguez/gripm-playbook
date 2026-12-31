---
id: PLAY-126
title: "Codify CLI and Gate DX Policy and simplify public CLI surface"
status: done
releasedAt: "v3.5.0"
claimed_by: "antigravity:4069e70b-74e1-4af4-aa6d-770689ff4180"
created_date: '2026-12-30'
updated_date: '2026-12-30'
labels:
  - "cli"
  - "dx"
  - "governance"
  - "docs"
dependencies: []
priority: high
type: improvement
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
### Problem Statement
As deterministic gates have grown across `@gripm/playbook` (15 public CLI commands across `audit`, `audit-repo`, `audit-harness`, `check-loc`, `verify`, `gate`, `review`, `release`, `extract-notes`), the user-facing CLI surface has accumulated overlapping commands, inconsistent flag support (`--format json` vs `--json`), and internal jargon. Furthermore, recurring rework in v3.1-v3.4 traced back to five preventable engineering gaps: `sync` leaking opt-in files into lite upgrades, false positives in blocking core rules, hooks/CI failing in shallow clones or looping, proliferating flags/baselines, and blocking exit-1 errors lacking a 1-line fix hint.

### Bounded Scope & PO Decisions (Gate R1)
- **Codify Permanent CLI, Gate & Opt-In DX Policy (`.agents/rules/cli-dx-policy.md`, repo-local - never synced to consumer repos):**
  1. **Single Mental Model & Zero Dotfile Proliferation:** Extend an existing command (`audit --url`) or config file (`.uxaudit.json`) before introducing new top-level commands, flags, or dotfiles; keep legacy aliases working without cluttering `--help`.
  2. **Zero-Config Universal Core & Zero-False-Positive Budget:** Every core gate runs out of the box with zero config; no blocking core rule ships without explicit negative (false-positive) tests; opinionated/layout-specific rules are strictly opt-in or `INFO`.
  3. **Opt-In N-1 Upgrade Safety & Clean Stdin Exit:** `sync` never injects opt-in files into repos that did not opt in (verified by N-1 upgrade tests), and interactive CLI prompts pause/unref `stdin` so processes exit cleanly (`< 3s`).
  4. **Real-Environment Contract for Hooks & CI:** Every hook and CI template must be verified against shallow clones / missing upstream, docs-only / zero-test diffs, and consecutive invocations (anti-loop idempotency).
  5. **Human-First Output, Consistent Flags & 1-Line Actionable Errors:** Plain jargon-free output, uniform `--json` / `--format json` / `--strict` / `--ratchet` support across gates, and every exit-1 error prints a 1-line remediation command/hint.
- **Wire Governance Check:** Reference `.agents/rules/cli-dx-policy.md` in `CONTRIBUTING.md` and keep concise simplicity/actionable-error reminders in `pm-orchestrator/SKILL.md` and `qa-auditor/SKILL.md` without bloating `AGENTS.md` or tripping skill prose budgets (`audit-harness --strict` stays green).
- **Simplify Public CLI Surface & Flag Parity (`scripts/lib/cli-router.mjs`, `scripts/audit-harness.mjs`, `scripts/release-audit.mjs`, `scripts/audit-engine.mjs`, `README.md`, `llms.txt`):**
  - Group `playbook --help` and `README.md` into clear sections (Setup & Hooks, Verification & Gates, Audits, Release & Utilities) clarifying `verify` (standalone, no backlog) vs `gate <ID>` (tracked backlog).
  - Fix stale `Usage: gripm audit` in `scripts/audit-engine.mjs` to `playbook audit-repo`.
  - Ensure `--json` and `--format json` / `--format=json` work consistently across `audit`, `audit-repo`, `audit-harness`, `check-loc`, `release audit`, `explain`, and `review`, and standardize `--json` in `--help`, `README.md`, and `llms.txt`.
- **Parity & Validation:** Keep docs-to-CLI parity tests (`tests/`), `npm run skills:sync`, `npm run check:all`, and `npm run audit:harness:strict` passing with exit `0`.

### Explicit Non-Goals
- Breaking or removing any existing CLI subcommand, bin entry, or flag (`--format json`, `extract-notes`, `audit-ux`, `gate --diff` all remain supported).
- Syncing `.agents/rules/cli-dx-policy.md` into consumer repositories (it governs `@gripm/playbook` evolution only).
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria

<!-- AC:BEGIN -->
- [x] #1 `.agents/rules/cli-dx-policy.md` codifies the 5 CLI, Gate, Opt-In & CI DX invariants (repo-local, not pushed to consumer repos) and is referenced by `CONTRIBUTING.md`, `pm-orchestrator/SKILL.md`, and `qa-auditor/SKILL.md` without regressing `playbook audit-harness --strict` or prose budgets.
- [x] #2 `playbook --help`, `README.md`, and `llms.txt` present a grouped, jargon-free CLI surface that clearly distinguishes `verify` (standalone) vs `gate <ID>` (backlog) and fixes the stale usage string in `scripts/audit-engine.mjs`.
- [x] #3 `--json` and `--format json` / `--format=json` work consistently across `audit`, `audit-repo`, `audit-harness`, `check-loc`, `release audit`, `explain`, and `review`, while preserving all backwards-compatible aliases (`audit-ux`, `extract-notes`, `loc`, `gate --diff`).
- [x] #4 Automated tests verify flag parity, grouped `--help`, policy presence, and CLI-to-docs parity; `npm run check:all` and `npm run audit:harness:strict` exit `0`.
<!-- AC:END -->
