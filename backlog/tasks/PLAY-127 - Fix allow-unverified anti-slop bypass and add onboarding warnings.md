---
id: PLAY-127
title: "Fix allow-unverified anti-slop bypass and add onboarding warnings"
status: done
releasedAt: "v3.5.1"
claimed_by: "antigravity:a8f1a476-94a8-4f07-8973-836747d1a69f"
created_date: '2027-01-02'
updated_date: '2027-01-02'
labels:
  - "bug"
  - "gate"
  - "dx"
  - "hooks"
dependencies: []
priority: high
type: bug
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
### Problem Statement
The v3.5.0 third-round audit identified a high-severity gate bypass (`R1`) and an onboarding friction gap:
1. **`R1` (`scripts/lib/diff-verify.mjs`):** `unverifiedCode` does not check `failures.length === 0`. When a repo has no `test`/`typecheck`/`build` script and `--allow-unverified` is passed, `verify` exits `0` even when anti-slop diagnostics (`SLOP-*`) or structural failures exist, and prints a false `"static diff/LOC/UX checks passed"` message.
2. **Onboarding friction (`scripts/init.mjs`, `scripts/lib/hooks-manager.mjs`, `scripts/hooks.mjs`):** In a new repo without `test`, `typecheck`, or `build` scripts, `init` + `hooks install` fails closed on every `git push` with `VERIFY UNVERIFIED` without warning the user during installation.
3. **Offline / CI docs (`README.md`):** Document `VERIFY UNVERIFIED` fail-closed default behavior accurately and recommend installing `@gripm/playbook` as a `devDependency` for offline or mirrored CI environments.

### Bounded Scope
- Require `failures.length === 0` in `unverifiedCode` in `scripts/lib/diff-verify.mjs` so anti-slop and structural failures always exit `1` regardless of `--allow-unverified`, and prioritize `--fast` in the `VERIFY UNVERIFIED` hint.
- Emit an explicit onboarding warning in `scripts/init.mjs` and `scripts/hooks.mjs` / `scripts/lib/hooks-manager.mjs` (both human output and `warnings[]` in JSON) when no `test`, `typecheck`, `validate`, `lint`, `check`, or `build` script is present in `package.json`.
- Update `README.md` to reflect fail-closed `VERIFY UNVERIFIED` and recommend `npm i -D @gripm/playbook` for offline/CI environments.
- Add regression tests in `tests/anti-slop-gaming.test.mjs`, `tests/hooks.test.mjs`, and `tests/init-minimalist.test.mjs`.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria

<!-- AC:BEGIN -->
- [x] #1 `verify --allow-unverified` (and `gate --diff --allow-unverified`) exits `1` and reports `VERIFY FAILED` whenever anti-slop (`SLOP-*`) or structural failures are present, even in repos with no `test`/`typecheck`/`build` scripts.
- [x] #2 `init` and `hooks install` emit an explicit onboarding warning (and `warnings[]` in `hooks install --json`) when `package.json` lacks a real `test`, `typecheck`/`validate`/`lint`/`check`, or `build` script.
- [x] #3 `README.md` accurately describes fail-closed `VERIFY UNVERIFIED` behavior and documents `npm i -D @gripm/playbook` for offline/CI environments without breaking CLI-to-docs parity or em-dash rules.
- [x] #4 Automated regression tests cover R1 (`SLOP + --allow-unverified -> exit 1`) and onboarding warnings; `npm run check:all` and `npm run audit:harness:strict` exit `0`.
<!-- AC:END -->
