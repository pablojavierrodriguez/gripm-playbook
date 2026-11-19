---
id: PLAY-086
title: "Scaffolding y validacion de agentes custom por proyecto (playbook agent create)"
status: ideas
created_date: '2026-11-15'
updated_date: '2026-11-15'
labels:
  - "agents"
  - "custom"
  - "validation"
  - "epic-agents-suite"
dependencies:
  - "PLAY-084"
priority: low
type: feature
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
### Problem Statement
Real-world projects require domain-specific custom agents (e.g., billing reviewer, regulatory compliance checker, legacy module migrator) tied to their own `DOMAIN.md` and local rules. Today there is no scaffold CLI, schema validator, or cross-harness compilation path for user-authored agents.

### Exploratory Scope & Architecture Sketch
- **Custom Agent Scaffold:** `npx @gripm/playbook agent create <name>` (interactive wizard or flags `--mode`, `--isolation`, `--skills`, `--stacks`) creates `.agents/agents/<name>.md` and compiles native targets for configured harnesses.
- **Static Validation:** Extend `scripts/lib/catalog-validator.mjs` and `scripts/validate-repo.mjs` to validate agent frontmatter fields and catch broken `skills[]` / `stacks[]` references.
- **Non-Destructive Upgrades:** Ensure `sync-playbook.mjs` preserves `user-authored` agents while still recompiling their harness outputs (`.claude/agents/`, `.cursor/agents/`, `.github/agents/`, `.opencode/agents/`).
- **Dependencies:** Intra-repo `PLAY-084` (canonical schema + multi-harness compiler). Note: exploratory `ideas` item pending Gate R1 refinement.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria

<!-- AC:BEGIN -->
- [ ] #1 `npx @gripm/playbook agent create <name>` scaffolds a valid `.agents/agents/<name>.md` file (with permissions, isolation, skills, stacks, and optional `DOMAIN.md` reference) and compiles it to active harnesses.
- [ ] #2 `scripts/validate-repo.mjs` and sync checks validate agent frontmatter syntax and verify that referenced `skills[]` and `stacks[]` exist.
- [ ] #3 `sync-playbook.mjs` classifies project-authored custom agents as `user-authored` and preserves them across Playbook upgrades while regenerating their harness targets.
- [ ] #4 Automated tests verify custom agent scaffolding, validation errors on invalid skills/permissions, and non-destructive upgrade syncs.
<!-- AC:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Build `agent create` scaffold helper and interactive/flag parser under `scripts/lib/`.
2. Add frontmatter schema and skill/stack reference validation to `scripts/lib/catalog-validator.mjs`.
3. Update `scripts/sync-playbook.mjs` to recompile `user-authored` `.agents/agents/*.md` files to active harnesses on sync without modifying the canonical source.
4. Add unit and E2E tests for scaffolding, validation, and upgrade preservation.
<!-- SECTION:PLAN:END -->
