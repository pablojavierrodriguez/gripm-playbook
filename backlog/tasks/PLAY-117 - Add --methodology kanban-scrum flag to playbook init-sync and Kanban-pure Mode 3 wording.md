---
id: PLAY-117
title: "Add --methodology kanban|scrum flag to playbook init/sync and Kanban-pure Mode 3 wording"
status: done
releasedAt: "v3.2.0"
claimed_by: "antigravity:35bf2ca6-601a-4b85-9298-23f9fac351c5"
created_date: '2026-12-24'
updated_date: '2026-12-25'
labels:
  - "cli"
  - "kanban"
  - "onboarding"
dependencies: []
priority: medium
type: enhancement
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
### Problem Statement
In `@gripm/playbook`, `TEAM_PLAYBOOK.md` still labels Mode 3 as "Full Sprint & Backlog Flow" and installs `SPRINT_SPEC_TEMPLATE.md` even for pure Kanban repositories that do not use sprints.

### Bounded Scope
- Add `--methodology kanban|scrum` flag to `scripts/init.mjs` and `scripts/sync-playbook.mjs` (persisted in `.gripm/playbook-lock.json` / config).
- When `methodology === 'kanban'`, omit sprint-only templates (`SPRINT_SPEC_TEMPLATE.md`) and avoid injecting sprint ceremony assumptions.
- Update Mode 3 wording in `.agents/TEAM_PLAYBOOK.md` to "Full Backlog & Delivery Flow (Kanban / Sprint)" so pure Kanban teams are first-class citizens.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria

<!-- AC:BEGIN -->
- [x] #1 `playbook init` and `playbook sync` accept `--methodology kanban|scrum` and persist the selection cleanly.
- [x] #2 Running with `--methodology kanban` omits `SPRINT_SPEC_TEMPLATE.md` and keeps synced rules free of mandatory sprint ceremony assumptions.
- [x] #3 Headless tests verify both `kanban` and `scrum` methodology sync paths and `npm run check:all` passes with exit code 0.
<!-- AC:END -->
