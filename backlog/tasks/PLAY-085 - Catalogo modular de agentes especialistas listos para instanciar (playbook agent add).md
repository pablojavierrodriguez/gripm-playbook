---
id: PLAY-085
title: "Catalogo modular de agentes especialistas listos para instanciar (playbook agent add)"
status: ideas
created_date: '2026-11-15'
updated_date: '2026-11-15'
labels:
  - "agents"
  - "catalog"
  - "cli"
  - "epic-agents-suite"
dependencies:
  - "PLAY-084"
  - "PLAY-077"
priority: medium
type: feature
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
### Problem Statement
Teams adopting `@gripm/playbook` need ready-to-use specialist agents tailored to common engineering boundaries (security auditing, database/migrations, test engineering, UX review) without suffering the "all-or-nothing" bureaucratic bloat of frameworks like BMAD.

### Exploratory Scope & Architecture Sketch
- **Core Role Refactor:** Migrate the 4 core roles (`principal-engineer`, `qa-auditor`, `product-designer`, `market-researcher`) to canonical `.agents/agents/*.md` definitions that compose core Skills and active Stack Packs.
- **Opt-In Specialist Catalog:** Ship a curated, modular catalog of specialist agents (`security-auditor`, `db-architect`, `test-engineer`, `ux-reviewer`) installed only on demand (`npx @gripm/playbook agent add <name>`), with explicit read-only vs. write boundaries.
- **CLI & Provenance Integration:** Add `agent list`, `agent add`, and `agent sync` subcommands in `scripts/lib/cli-router.mjs`, registering template hashes in `.playbook-manifest.json` / `.gripm/playbook-lock.json` via the existing sync classifier.
- **Dependencies:** Intra-repo `PLAY-084` (canonical schema + multi-harness compiler) and `PLAY-077` (Stack Packs catalog). Note: exploratory `ideas` item pending Gate R1 refinement.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria

<!-- AC:BEGIN -->
- [ ] #1 The 4 core roles (`principal-engineer`, `qa-auditor`, `product-designer`, `market-researcher`) are expressed as canonical `.agents/agents/*.md` profiles composing existing Skills and detected Stack Packs.
- [ ] #2 An opt-in catalog of ready-to-use specialist agents (e.g. `security-auditor`, `db-architect`, `test-engineer`, `ux-reviewer`) is installable on demand without adding bloat to default `init`.
- [ ] #3 CLI exposes `agent list`, `agent add <name>`, and `agent sync` with provenance tracking so user edits are never silently overwritten.
- [ ] #4 Validation checks and CLI tests verify catalog integrity, on-demand installation, and `npm run check:all` exits 0.
<!-- AC:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Convert the 4 core roles into canonical `.agents/agents/*.md` templates referencing core skills and stack placeholders.
2. Author curated specialist agent templates in `.agents/agents/catalog/` (or manifest-indexed registry) with minimal, high-signal tool boundaries.
3. Implement `agent list|add|sync` CLI commands in `scripts/lib/cli-router.mjs` using `sync-classifier.mjs` provenance rules.
4. Add CLI integration tests and manifest parity checks in `scripts/validate-repo.mjs`.
<!-- SECTION:PLAN:END -->
