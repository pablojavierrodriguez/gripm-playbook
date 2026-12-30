---
id: PLAY-126
title: "Codify CLI and Gate DX Policy and simplify public CLI surface"
status: draft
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
As deterministic gates have grown across `@gripm/playbook` (15 public CLI commands across `audit`, `audit-repo`, `audit-harness`, `check-loc`, `verify`, `gate`, `review`, `release`, `extract-notes`), the user-facing CLI surface has accumulated overlapping commands, inconsistent flag examples (`--format json` vs `--json`), and internal jargon. Without an explicit design policy, future gates risk proliferating new top-level commands, dotfiles, and flags that force users to rely on an AI agent to translate basic usage.

### Bounded Scope & PO Decisions (Gate R1)
- **Codify Permanent CLI & Gate DX Policy (`.agents/rules/cli-dx-policy.md`):**
  1. **Single Mental Model:** Extend an existing command (e.g. `audit --url ...`) before adding a new top-level command; preserve legacy aliases for backwards compatibility without duplicating sibling entries in `--help`.
  2. **Zero-Config Universal Core:** Every gate delivers clear signal out of the box with zero configuration and zero false positives across stacks; opinionated or layout/domain-specific checks are strictly opt-in via explicit project config.
  3. **No Dotfile Proliferation:** Extend an existing domain config file (e.g. `"runtime"` inside `.uxaudit.json`) before introducing a new dotfile.
  4. **Human-First Output & Consistent Flags:** Plain, jargon-free human output understandable in 5 seconds, and uniform flags (`--json`, `--strict`, `--ratchet`, `--update-baseline`) across all gates.
  5. **Frictionless Backwards-Compatible Evolution:** Never break existing scripts/aliases and never add files to default `playbook init`.
- **Wire Governance Check:** Reference `.agents/rules/cli-dx-policy.md` in `pm-orchestrator/SKILL.md` (Gate R1) and `qa-auditor/SKILL.md` (Public Surface & Docs Parity) without bloating `AGENTS.md` (keep `audit-harness --strict` green).
- **Simplify Public CLI Surface (`scripts/lib/cli-router.mjs`, `README.md`, `llms.txt`):**
  - Clarify primary user-facing groupings in `--help` and `README.md` (Setup, Verification, Audits, Release) so users immediately know when to use `verify` (no backlog) vs `gate <ID>` (backlog), and how `audit` / `audit-repo` / `audit-harness` relate.
  - Keep `extract-notes` and legacy aliases (`audit-ux`, `loc`, `gate --diff`) 100% functional while removing redundant top-level clutter from `--help` examples.
  - Standardize `--json` across `--help`, `README.md`, and `llms.txt` examples (keeping `--format json` supported everywhere it exists today).
- **Parity & Validation:** Keep docs-to-CLI parity tests (`tests/`), `.playbook-manifest.json`, `npm run check:all`, and `npm run audit:harness:strict` passing with exit `0`.

### Explicit Non-Goals
- Breaking or removing any existing CLI subcommand, bin entry, or flag (`--format json`, `extract-notes`, `audit-ux`, `gate --diff` all remain supported).
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria

<!-- AC:BEGIN -->
- [ ] #1 `.agents/rules/cli-dx-policy.md` codifies the 5 CLI & Gate DX invariants and is referenced by `pm-orchestrator/SKILL.md` and `qa-auditor/SKILL.md` without regressing `playbook audit-harness --strict`.
- [ ] #2 `playbook --help`, `README.md`, and `llms.txt` present a grouped, jargon-free CLI surface that clearly distinguishes `verify` (standalone) vs `gate <ID>` (backlog) and clarifies `audit` / `audit-repo` / `audit-harness` / `release`.
- [ ] #3 `--json` is documented and supported consistently across all audit/check/gate commands while retaining backwards compatibility with `--format json` and all existing aliases (`audit-ux`, `extract-notes`, `loc`, `gate --diff`).
- [ ] #4 `.playbook-manifest.json`, `FALLBACK_CORE_FILES`, and CLI-to-docs parity tests are updated cleanly, and `npm run check:all` plus `npm run audit:harness:strict` exit `0`.
<!-- AC:END -->
