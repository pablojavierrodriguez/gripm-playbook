---
id: PLAY-107
title: "Hardening Cross-Cutting Propagation, Portal Overlays & Multi-Project Gates"
status: done
releasedAt: "v3.1.0"
created_date: '2026-12-05'
updated_date: '2026-12-06'
labels: []
dependencies: []
priority: high
type: feature
raw_status: "doing"
claimed_by: "antigravity:pe-play-107"
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
### Problem Statement
Post-mortem / /learn retrospective across 7 rapid releases (v0.20.0 -> v0.24.2, 85 commits, 24 fixes) in a production PWA using @gripm/playbook@3.0.0 surfaced four recurring framework-level failure patterns not yet addressed in v3.0.0 (which already covers pure state updaters, StrictMode resilience, upgrade-path testing, 2-strikes rule, UX-018..020, release(vX.Y.Z), and PLAY-049 Anti-Premature-Tagging):
1. New calculation modes or visibility flags wired to primary screens but missed in secondary charts/reports ("feature leakage").
2. Full-screen overlays blocked by Radix document.body { pointer-events: none } or lazy/Suspense mount gaps, and mobile inactivity timers missing touchstart/scroll listeners.
3. Sub-project gates (e.g. typecheck:functions, typecheck:e2e, check:sql) skipped during primary app verification.
4. New persisted fields silently dropped in export/backup/restore round-trips or missed on hard reset/purge.

### Bounded Scope (v2 - aligned with PLAY-049)
Framework-agnostic improvements only (zero project-specific symbols or domain rules):
- Harden UX-018 and add UX-021 in scripts/ux-rules.json + .agents/skills/code-level-ux-auditor/SKILL.md (+ fixtures/tests and rule count updates in README.md, llms.txt, qa-auditor/SKILL.md).
- Add Cross-Cutting Mode/Flag Propagation Checklist (Section 9.3) and Export / Backup / Purge Round-Trip Invariant (Sections 2 & 3) in .agents/skills/principal-engineer/SKILL.md.
- Extend Verification Pyramid (Steps 1 & 2) for secondary package.json gates and Radix portal headless overlay test in .agents/skills/qa-auditor/SKILL.md.
- Retain PLAY-049 Anti-Premature-Tagging Rule without modifying templates/ci-release-template.yml.
- Sync root skills/ mirror and validate with full Verification Pyramid + clean-context QA audit.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria

<!-- AC:BEGIN -->
- [x] #1 UX-018 in scripts/ux-rules.json and .agents/skills/code-level-ux-auditor/SKILL.md is hardened to document createPortal(..., document.body), pointer-events-auto against Radix document.body pointer-events: none, and synchronous import for full-screen lock/security overlays without breaking existing rule ID/title compatibility.
- [x] #2 UX-021 (Mobile idle/activity listeners missing touchstart/scroll) is added to scripts/ux-rules.json (profile web-core, severity WARNING) and documented in .agents/skills/code-level-ux-auditor/SKILL.md, with updated rule counts (21 rules, UX-001..UX-021) across SKILL.md, qa-auditor/SKILL.md, README.md, and llms.txt, plus positive and false-positive regression tests in tests/audit-ux.test.mjs and tests/fixtures/react-app/.
- [x] #3 .agents/skills/principal-engineer/SKILL.md documents the Cross-Cutting Mode/Flag Propagation Checklist in Section 9.3 and the Export / Backup / Purge Round-Trip Invariant in Sections 2 and 3.
- [x] #4 .agents/skills/qa-auditor/SKILL.md extends the Verification Pyramid (Steps 1 & 2) to include secondary typecheck/schema gates defined in package.json when sub-project files are touched, and requires a Radix/Dialog portal headless test in Step 2 asserting document.body portal mounting and clickability while document.body.style.pointerEvents = 'none'.
- [x] #5 Root skills/ mirror is synced via npm run skills:sync (100% parity), zero em/en-dashes introduced, and npm run check:all exits 0.
<!-- AC:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Align PLAY-107 acceptance criteria with v2 scope (remove obsolete ci-release-template.yml AC per PLAY-049).
2. Harden UX-018 and add UX-021 in scripts/ux-rules.json and .agents/skills/code-level-ux-auditor/SKILL.md; add positive/negative fixtures and tests in tests/fixtures/react-app/ and tests/audit-ux.test.mjs; update rule counts (20 -> 21) in README.md and llms.txt.
3. Update .agents/skills/principal-engineer/SKILL.md with Cross-Cutting Mode/Flag Propagation Checklist (Section 9.3) and Export / Backup / Purge Round-Trip Invariant (Sections 2 & 3).
4. Update .agents/skills/qa-auditor/SKILL.md with secondary package.json typecheck/schema gates (Steps 1 & 2), Radix/Dialog portal headless overlay test (Step 2), and UX-021 in Step 5.
5. Run npm run skills:sync, npm run plugin:sync -- --check, and npm run check:all; tick all ACs and submit PLAY-107 (doing -> review) for clean-context qa-auditor certification.
<!-- SECTION:PLAN:END -->
