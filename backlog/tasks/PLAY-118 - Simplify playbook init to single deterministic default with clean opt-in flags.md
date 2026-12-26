---
id: PLAY-118
title: "Simplify playbook init to a single deterministic default with clean opt-in flags (--board, --sprints, --roles, --ci)"
status: done
releasedAt: "v3.3.0"
claimed_by: "antigravity:35bf2ca6-601a-4b85-9298-23f9fac351c5"
created_date: '2026-12-25'
updated_date: '2026-12-26'
labels:
  - "cli"
  - "onboarding"
  - "dx"
  - "minimalism"
dependencies: []
priority: high
type: enhancement
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
### Problem Statement
`scripts/init.mjs` accumulated 25+ CLI options across 4 overlapping conceptual axes (`--tier`, `--preset`, `--mode`, `--methodology`) and up to 9 interactive wizard questions, making fresh onboarding feel bureaucratic rather than minimalist deterministic control.

### Bounded Scope & PO Decisions (Gate R1)
- **Single Minimalist Default (`npx @gripm/playbook init`):**
  - Installs minimal `AGENTS.md` (< 80 lines), deterministic verification scripts (`verify`, `audit`, `check-loc`, `audit-ux`), and detected/selected AI harness adapter(s) + auto-detected stack packs.
  - Zero `backlog/tasks/`, zero sprints, zero full 7-role `.agents/skills/` bundle unless opted in.
- **Clean Direct Opt-In Flags (no `--with-` prefix):**
  - `--board`: integrate with `@gripm/board` (Tracked Mode: `.gripm/config.json`, `backlog/tasks/`, `gate <ID>`, `release audit`).
  - `--sprints`: enable Scrum sprint templates (`SPRINT_SPEC_TEMPLATE.md`); default without `--sprints` is pure Kanban.
  - `--roles`: install the full 7-role `.agents/skills/` suite and 6 slash commands.
  - `--ci`: generate `.github/workflows/gripm-audit.yml` using the official `pablojavierrodriguez/gripm-playbook@v3` GitHub Action with SARIF.
- **Zero Breaking Changes:**
  - Legacy flags (`--tier`, `--preset`, `--mode`, `--methodology`, `--skills`, `--scripts`, `--docs`) remain accepted silently in the CLI parser for backwards compatibility with existing scripts/CI, while being removed from the primary `--help` surface and interactive wizard.
  - Interactive wizard collapses from 9 questions to 3 concrete steps (project/language, AI harness, optional modules `--board`/`--sprints`/`--roles`/`--ci`).
  - Existing repos running `playbook sync` preserve their `.gripm/playbook-lock.json` selections without removing installed roles or changing modes.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria

<!-- AC:BEGIN -->
- [x] #1 `scripts/init.mjs` supports clean opt-in flags `--board`, `--sprints`, `--roles`, and `--ci`, with a single minimalist deterministic default (minimal `AGENTS.md` + deterministic scripts + harness adapter; no roles/board/sprints/CI unless requested).
- [x] #2 Interactive wizard and primary `--help` output expose the simplified 3-step minimalist flow while legacy flags (`--tier`, `--preset`, `--mode`, `--methodology`, `--skills`, `--scripts`, `--docs`) remain backwards-compatible in the parser.
- [x] #3 `--ci` generates `.github/workflows/gripm-audit.yml` referencing `pablojavierrodriguez/gripm-playbook@v3` with SARIF upload (non-destructive if already present unless `--force`).
- [x] #4 `scripts/init.mjs` and helper modules stay strictly under 500 LOC (0 `check:loc` warnings) and `npm run check:all` + `npm run audit:repo:strict` pass with exit 0 including new unit/integration tests.
<!-- AC:END -->
