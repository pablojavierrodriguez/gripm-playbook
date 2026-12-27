---
id: PLAY-119
title: "Add mechanical anti-gaming test integrity check to verify and anti-slop"
status: done
releasedAt: "v3.3.0"
claimed_by: "antigravity:35bf2ca6-601a-4b85-9298-23f9fac351c5"
created_date: '2026-12-25'
updated_date: '2026-12-26'
labels:
  - "quality"
  - "anti-slop"
  - "testing"
  - "deterministic-control"
dependencies: []
priority: high
type: feature
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
### Problem Statement
AI agents sometimes "game" verification gates by silently skipping tests (`.skip`, `.only`, `xit`, `xdescribe`, `test.todo`), deleting test assertions (`expect(...)`, `assert.*`), or weakening test coverage in the same diff to force a green build.

### Bounded Scope & PO Decisions (Gate R1)
- Extend `scripts/lib/anti-slop.mjs` and `scripts/lib/error-catalog.mjs` with deterministic diff-level anti-gaming checks on added/removed lines in test files (`*.test.*`, `*.spec.*`, `tests/**`, `__tests__/**`):
  - **SLOP-004 (`test-skip-or-only`):** Detect newly introduced `.skip(`, `.only(`, `xit(`, `xdescribe(`, `xtest(`, `fit(`, `fdescribe(`, `test.todo(`, `it.todo(` in added lines of test files.
  - **SLOP-005 (`test-assertion-removal`):** Detect net assertion deletion in modified test files when a diff removes more assertions (`assert.*`, `expect(...)`) than it adds (net decrease >= 1 without replacing them), surfaced as a deterministic anti-gaming finding in `verify` / `gate --diff` / `gate <ID>`.
- Register `SLOP-004` and `SLOP-005` in `scripts/lib/error-catalog.mjs` so `playbook explain SLOP-004` / `SLOP-005` and SARIF v2.1.0 outputs work seamlessly.
- Keep all modified scripts strictly under 500 LOC (0 `check:loc` warnings) and avoid false positives on non-test source files or fixture strings inside `anti-slop` tests.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria

<!-- AC:BEGIN -->
- [x] #1 `scripts/lib/anti-slop.mjs` detects newly added test skips/focuses (`SLOP-004`: `.skip`, `.only`, `xit`, `xdescribe`, `xtest`, `fit`, `fdescribe`, `test.todo`, `it.todo`) in test files on `git diff`.
- [x] #2 `scripts/lib/anti-slop.mjs` detects net assertion removal (`SLOP-005`) in modified test files when assertions (`assert.*`, `expect(...)`) are deleted without equivalent replacement.
- [x] #3 `SLOP-004` and `SLOP-005` are registered in `scripts/lib/error-catalog.mjs` with remediation guidance for `playbook explain` and SARIF output.
- [x] #4 Headless tests cover positive detection, replacement neutrality, and non-test file exclusion; `npm run check:all` and `npm run audit:repo:strict` pass with 0 errors and 0 `check:loc` warnings.
<!-- AC:END -->
