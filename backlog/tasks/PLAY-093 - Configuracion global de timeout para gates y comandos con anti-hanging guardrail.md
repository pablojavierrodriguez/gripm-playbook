---
id: PLAY-093
title: "Configuracion global de timeout para gates y comandos con anti-hanging guardrail"
status: done
created_date: '2026-11-19'
updated_date: '2026-12-20'
labels:
  - "gate-qa"
  - "dx"
  - "configuration"
  - "cli"
dependencies: []
priority: medium
type: feature
releasedAt: "v3.0.0"
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
### Problem Statement
`DEFAULT_STEP_TIMEOUT_MS` in `scripts/lib/pyramid.mjs` defaults to `120` seconds (`2 * 60 * 1000`). While `gate-qa.mjs` and `diff-verify.mjs` accept a `--timeout <seconds>` CLI flag, other entrypoints (such as `gate-review-items.mjs` and `playbook` CLI wrappers) do not expose or forward `--timeout`, and there is no persistent project-level or environment-level configuration so consumers with larger test/build suites must pass `--timeout` manually on every run or see gates fail at 120s.

### Bounded Scope & Decisions (Gate R1)
- **In-Scope:**
  - Introduce a shared timeout resolution helper (e.g. `resolveStepTimeoutMs(argv, projectRoot)`) with clear precedence:
    1. Explicit CLI flag `--timeout <seconds>` (highest priority).
    2. Environment variable (e.g. `PLAYBOOK_TIMEOUT` / `PLAYBOOK_STEP_TIMEOUT`, in seconds).
    3. Project configuration (e.g. `.playbookrc.json` or `package.json` `"playbook": { "timeout": <seconds> }`).
    4. Default fallback `DEFAULT_STEP_TIMEOUT_MS` (`120` seconds).
  - Propagate `--timeout` and project/env config consistently across all gate/verification commands (`gate-qa.mjs`, `diff-verify.mjs`, `gate-review-items.mjs`, `cli.mjs` / `playbook` wrapper, and any other command executing pyramid/subprocess steps).
  - Validate invalid values (non-numeric, `<= 0`) with clear error/warning messaging instead of silent fallback.
  - Document the configuration options in `README.md` / skill docs (preserving the Standard Hyphen Rule).
- **Out-of-Scope:**
  - Removing the anti-hanging timeout guardrail altogether (timeout remains bounded and configurable, not disabled by default).

### Technical Blast Radius
- `scripts/lib/pyramid.mjs`
- `scripts/gate-qa.mjs`
- `scripts/lib/diff-verify.mjs`
- `scripts/gate-review-items.mjs`
- `scripts/cli.mjs` (or main CLI router)
- `tests/gate-qa.test.mjs` (and/or dedicated CLI/pyramid timeout tests)
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria

<!-- AC:BEGIN -->
- [x] #1 A shared helper resolves step timeout in milliseconds using explicit precedence: CLI `--timeout <seconds>` > env var (`PLAYBOOK_TIMEOUT`) > project config (`.playbookrc.json` or `package.json` `playbook.timeout`) > default 120s (`DEFAULT_STEP_TIMEOUT_MS`).
- [x] #2 All gate and verification commands that execute bounded steps (`gate-qa.mjs`, `diff-verify.mjs`, `gate-review-items.mjs`, and `playbook` CLI entrypoints) honor and forward the resolved timeout consistently.
- [x] #3 Invalid timeout values (e.g. `<= 0` or `NaN` in `--timeout`, env var, or config) fail fast with a clear, actionable message rather than silently falling back to 120s.
- [x] #4 Unit tests verify CLI flag, env var, project config, precedence order, and invalid value handling, and `npm run check:all` exits with code 0.
<!-- AC:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Audit all commands in `scripts/` that use `timeout` or `executePyramid` to map every entrypoint.
2. Add `resolveStepTimeoutMs` in `scripts/lib/pyramid.mjs` (or a small shared helper) supporting `--timeout`, `PLAYBOOK_TIMEOUT`, `.playbookrc.json` / `package.json` `playbook.timeout`, and `120s` default with strict positive-number validation.
3. Wire `resolveStepTimeoutMs` into `gate-qa.mjs`, `diff-verify.mjs`, `gate-review-items.mjs`, and CLI routing.
4. Add unit tests for precedence and validation, update docs, and run `npm run check:all`.
<!-- SECTION:PLAN:END -->
