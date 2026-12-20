---
id: PLAY-091
title: "Blindaje de zonas criticas: updaters puros, StrictMode, upgrade path y regla de 2 strikes"
status: done
created_date: '2026-11-19'
updated_date: '2026-12-20'
labels:
  - "principal-engineer"
  - "qa-auditor"
  - "react"
  - "testing"
  - "resilience"
dependencies: []
priority: medium
type: feature
releasedAt: "v3.0.0"
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
### Problem Statement
Real-world production regressions highlighted three critical engineering and QA blind spots missing from Playbook skills and stack packs:
1. Side effects (UUID generation, storage/cache sync, cross-store `setState`) inside state updater callbacks (`setState(prev => ...)`) pass tests mounted without `<React.StrictMode>` and fail in development/production under React 18+ double-invocation.
2. Migrations lack explicit upgrade-path verification against real production-format persisted payloads before applying local or schema transforms.
3. Repeated consecutive hotfixes in the same critical module/zone accumulate fragile patches without forcing a Root Cause Analysis and invariant review (currently the Circuit Breaker only covers 2 failed red-test attempts inside one debug session).

### Bounded Scope & Decisions (Gate R1)
- **In-Scope:**
  - Update `.agents/skills/principal-engineer/SKILL.md` and `.agents/skills/qa-auditor/SKILL.md` (keeping core prose stack-agnostic for `validate-repo.mjs` `checkCorePurity()`) to codify:
    1. Pure, idempotent state updater callbacks (zero side effects inside updater functions, verified under strict double-invocation wrappers).
    2. Upgrade-path testing from production-format data fixtures prior to running migrations.
    3. **Module Hotfix 2-Strikes Rule** extending Section 14 Circuit Breaker (halting ad-hoc patches on a 2nd consecutive hotfix to the same module/zone in a release series until RCA and invariant review complete).
  - Update `.agents/skills/pm-orchestrator/SKILL.md` to enforce the 2-strikes escalation before dispatching a second consecutive hotfix to the same module.
  - Update `.agents/stacks/react/STACK.md` and `.agents/stacks/testing/skills/testing-patterns/SKILL.md` with explicit `setState(prev => ...)` purity rules, `<React.StrictMode>` default test wrappers, and upgrade-path fixture patterns.
  - Synchronize `skills/` mirror via `npm run skills:sync`.
- **Out-of-Scope:**
  - Adding new AST linter rules to `scripts/ux-rules.json` for `setState` callback parsing.

### Technical Blast Radius
- `.agents/skills/principal-engineer/SKILL.md`, `skills/principal-engineer/SKILL.md`
- `.agents/skills/qa-auditor/SKILL.md`, `skills/qa-auditor/SKILL.md`
- `.agents/skills/pm-orchestrator/SKILL.md`, `skills/pm-orchestrator/SKILL.md`
- `.agents/stacks/react/STACK.md`
- `.agents/stacks/testing/skills/testing-patterns/SKILL.md`, `skills/testing-patterns/SKILL.md`
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria

<!-- AC:BEGIN -->
- [x] #1 .agents/skills/principal-engineer/SKILL.md and .agents/skills/qa-auditor/SKILL.md enforce pure, idempotent state updater callbacks (prohibiting ID generation, storage/cache writes, network sync, or cross-store mutations inside updaters) in stack-agnostic language compatible with checkCorePurity().
- [x] #2 .agents/stacks/react/STACK.md and .agents/stacks/testing/skills/testing-patterns/SKILL.md explicitly prescribe pure setState(prev => ...) updaters and wrapping rendered UI trees in <React.StrictMode> by default in headless component tests.
- [x] #3 .agents/skills/principal-engineer/SKILL.md (Section 5), .agents/skills/qa-auditor/SKILL.md (Mandatory Headless Audits), and .agents/stacks/testing/skills/testing-patterns/SKILL.md mandate upgrade-path tests that hydrate data in the current production payload/schema format before running local or database migrations.
- [x] #4 .agents/skills/principal-engineer/SKILL.md (Section 14 Circuit Breaker), .agents/skills/pm-orchestrator/SKILL.md, and .agents/skills/qa-auditor/SKILL.md establish the Module Hotfix 2-Strikes Rule: a second consecutive hotfix on the same module/zone in a release series halts ad-hoc patching until RCA, domain invariant review, and regression test gap analysis are documented.
- [x] #5 npm run skills:sync produces 0 drift and npm run check:all exits with code 0.
<!-- AC:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Update `.agents/skills/principal-engineer/SKILL.md` (sections 2, 5, and 14) with pure state updaters, upgrade-path hydration tests, and the Module Hotfix 2-Strikes Rule.
2. Update `.agents/skills/qa-auditor/SKILL.md` and `.agents/skills/pm-orchestrator/SKILL.md` to mirror verification and escalation duties for strict double-invocation testing, upgrade-path tests, and 2-strikes module freezes.
3. Update `.agents/stacks/react/STACK.md` and `.agents/stacks/testing/skills/testing-patterns/SKILL.md` with concrete `<React.StrictMode>` test wrapper and `setState(prev => ...)` examples.
4. Run `npm run skills:sync` and `npm run check:all` to verify mirror parity, core purity, and all tests.
<!-- SECTION:PLAN:END -->
