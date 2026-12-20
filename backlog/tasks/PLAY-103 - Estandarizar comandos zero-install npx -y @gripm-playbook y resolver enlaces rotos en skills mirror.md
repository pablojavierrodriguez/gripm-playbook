---
id: PLAY-103
title: "Estandarizar comandos zero-install npx -y @gripm/playbook y resolver enlaces rotos en skills mirror"
status: done
created_date: '2026-12-02'
updated_date: '2026-12-20'
labels:
  - "skills"
  - "cli"
  - "zero-install"
  - "docs"
  - "adr"
dependencies:
  - "PLAY-074"
  - "PLAY-082"
priority: high
type: bug
milestone: "v3.0.0"
claimed_by: "antigravity:pe-play-103"
releasedAt: "v3.0.0"
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
### Problem Statement
1. **Broken `npx playbook ...` invocations in Standalone / Zero-Install mode:** Generated templates, native agents, workflows, README, and core skills still invoke `npx playbook ...`, which tries to download an unrelated npm package `playbook` whenever `@gripm/playbook` is not locally installed in `node_modules`.
2. **11 broken relative links in `skills/` mirror:** Mirroring `.agents/skills/` to root `skills/` left 11 broken `../../TEAM_PLAYBOOK.md`, `../../STATE_MACHINE.md`, and `../../rules/git-workflow.md` links, which were hidden by skipping `skills/` in `scripts/lib/doc-checks.mjs`.

### Bounded Scope
- Standardize `npx playbook ...` -> `npx -y @gripm/playbook ...` across templates, agents, workflows, commands, README, and skills.
- Replace cross-directory `../../...` Markdown links in `.agents/skills/*/SKILL.md` with inline code references (preserving internal `./references/*` links), re-sync `skills/` and `agents/`, and remove the `skills/` exemption from `checkMarkdownLinks()` in `scripts/lib/doc-checks.mjs`.
- Add mechanical guard in `validate-repo.mjs` preventing bare `npx playbook ` in standalone/plugin artifacts.
- Author `docs/adr/ADR-002-portable-skills-mirror-and-zero-install-cli-contract.md` and update `docs/adr/README.md`, `README.md`, and `llms.txt`.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria

<!-- AC:BEGIN -->
- [x] #1 Zero bare `npx playbook ` invocations remain across `scripts/lib/antigravity-agents.mjs`, `scripts/lib/harness-templates.mjs`, `scripts/lib/tier-templates.mjs`, `scripts/init.mjs`, `agents/*.md`, `.agents/`, `.claude/commands/`, `skills/`, and `README.md` (standardized to `npx -y @gripm/playbook ...`).
- [x] #2 All 11 broken relative links in `skills/` are eliminated while preserving 100% byte parity with `.agents/skills/` and keeping internal `./references/*` links valid.
- [x] #3 `scripts/lib/doc-checks.mjs` validates Markdown links inside `skills/` (exemption removed) and `scripts/validate-repo.mjs` rejects bare `npx playbook ` regressions in plugin/standalone artifacts.
- [x] #4 `docs/adr/ADR-002-portable-skills-mirror-and-zero-install-cli-contract.md` is authored and indexed in `docs/adr/README.md`, and `README.md` / `llms.txt` are aligned.
- [x] #5 `npm run plugin:sync -- --check`, `npm run validate`, and regression tests in `tests/validate-repo.test.mjs`, `tests/root-skills.test.mjs`, and `tests/cli-router-zero-install.test.mjs` pass with exit 0.
<!-- AC:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Migrate bare `npx playbook ` commands to `npx -y @gripm/playbook ` across renderers, workflows, skills, and README.
2. Replace out-of-folder `../../` links in `.agents/skills/*/SKILL.md` with inline code pointers and run `npm run plugin:sync`.
3. Remove the `skills/` skip in `scripts/lib/doc-checks.mjs` and add bare `npx playbook ` regression check in `scripts/validate-repo.mjs`.
4. Author `docs/adr/ADR-002-portable-skills-mirror-and-zero-install-cli-contract.md` and index it in `docs/adr/README.md`.
5. Add regression tests and run verification.
<!-- SECTION:PLAN:END -->
