---
id: PLAY-115
title: "Formalize taskless maintenance and hygiene lane in TEAM_PLAYBOOK, STATE_MACHINE, and release-management"
status: done
releasedAt: "v3.2.0"
claimed_by: "antigravity:35bf2ca6-601a-4b85-9298-23f9fac351c5"
created_date: '2026-12-24'
updated_date: '2026-12-25'
labels:
  - "methodology"
  - "dx"
  - "governance"
dependencies: []
priority: high
type: enhancement
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
### Problem Statement
Although `TEAM_PLAYBOOK.md` defines Mode 1 (Surgical Focus / Zero Bureaucracy) and `playbook gate --diff` supports taskless verification, `gate-qa` and `release-management` still implicitly push teams to create individual `.md` backlog tickets for microscopic hygiene fixes (e.g., removing 2 `exhaustive-deps` warnings or CSS token cleanup).

### Bounded Scope
- Document an explicit **Maintenance / Hygiene Lane** in `.agents/TEAM_PLAYBOOK.md`, `.agents/STATE_MACHINE.md`, and `.agents/skills/release-management/SKILL.md`:
  - Define clear criteria for when hygiene/refactor/lint chores go directly via grouped commit/PR (`chore:` / `refactor:` verified by `playbook gate --diff`) without creating individual `backlog/tasks/*.md` files.
  - Reserve `backlog/tasks/*.md` for user-facing value units, architectural changes, and real bugs.
  - Ensure `release-management` accounts for grouped hygiene commits cleanly in release notes without flagging them as orphan state lies.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria

<!-- AC:BEGIN -->
- [x] #1 `.agents/TEAM_PLAYBOOK.md` and `.agents/STATE_MACHINE.md` explicitly define the Maintenance / Hygiene Lane (grouped `chore:`/`refactor:` + `playbook gate --diff`, no micro-tickets required).
- [x] #2 `.agents/skills/release-management/SKILL.md` documents how taskless hygiene commits are summarized in release notes without blocking `release:audit`.
- [x] #3 Mirror sync (`npm run skills:sync`) and `npm run check:all` pass with exit code 0.
<!-- AC:END -->
