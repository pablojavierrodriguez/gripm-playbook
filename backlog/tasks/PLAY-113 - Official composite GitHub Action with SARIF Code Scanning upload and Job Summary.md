---
id: PLAY-113
title: "Official composite GitHub Action with SARIF Code Scanning upload and Job Summary"
status: done
releasedAt: "v3.2.0"
claimed_by: "antigravity:35bf2ca6-601a-4b85-9298-23f9fac351c5"
created_date: '2026-12-24'
updated_date: '2026-12-25'
labels:
  - "ci"
  - "github-action"
  - "sarif"
  - "distribution"
dependencies:
  - "PLAY-098"
  - "PLAY-099"
priority: high
type: feature
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
### Problem Statement
`@gripm/playbook` already ships deterministic static codebase health auditing (`audit-repo --format sarif`), canonical error codes (`PLAY-098`), and Spec-to-Code drift detection (`PLAY-099`), but teams still have to wire manual `npx` commands, SARIF file redirection, and `upload-sarif` steps in their GitHub Actions workflows.

### Bounded Scope & Decisions (Gate R1)
- **Location:** Root `action.yml` directly in `pablojavierrodriguez/gripm-playbook` (`uses: pablojavierrodriguez/gripm-playbook@v3`), running as a composite action directly from `${{ github.action_path }}/scripts/github-action.mjs` with zero `npx` cold-start.
- **Defaults:** `strict: false` (non-blocking day-1 adoption), `upload-sarif: true`, `step-summary: true`, `run-ux-audit: false` (opt-in).
- **Security:** Pass all action inputs via `env:` into `scripts/github-action.mjs` (never interpolate `${{ inputs.* }}` directly into shell commands).
- **Outputs:** `score`, `sarif-file`, `critical-count`, `drift-count`, `ux-errors`, `passed`.
- **Out-of-Scope:** Separate `gripm-action` repository or PR comment bot requiring `pull-requests: write` tokens.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria

<!-- AC:BEGIN -->
- [x] #1 Root `action.yml` defines a valid composite GitHub Action with inputs (`path`, `strict`, `sarif-file`, `upload-sarif`, `run-ux-audit`, `ux-profile`, `max-lines`, `warn-lines`, `step-summary`, `node-version`), outputs (`score`, `sarif-file`, `critical-count`, `drift-count`, `ux-errors`, `passed`), safe `env:` input passing, and conditional `github/codeql-action/upload-sarif@v3` upload.
- [x] #2 `scripts/github-action.mjs` executes `scanCodebase` + `buildAuditSarif` (and opt-in `audit-ux-code.cjs` when `run-ux-audit` is `true`), writes valid SARIF 2.1.0 to `sarif-file`, populates `GITHUB_OUTPUT`, writes a Markdown summary table to `GITHUB_STEP_SUMMARY`, and enforces exit code `1` only when `strict: true` and critical findings exist.
- [x] #3 Headless test suite `tests/github-action.test.mjs` verifies `action.yml` security/schema, clean & dirty repo runs, strict vs. non-strict exit behavior, SARIF 2.1.0 output, `GITHUB_OUTPUT`, `GITHUB_STEP_SUMMARY`, and opt-in `run-ux-audit`.
- [x] #4 `README.md` documents drop-in GitHub Actions usage (`uses: pablojavierrodriguez/gripm-playbook@v3`) with required permissions (`security-events: write`) and key inputs/outputs.
- [x] #5 Full Verification Pyramid (`npm run check:all` = `validate`, `check:loc`, `npm test`) passes with exit code 0.
<!-- AC:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Create `scripts/github-action.mjs` exporting testable runner and summary formatters.
2. Create root `action.yml` composite action invoking `scripts/github-action.mjs` and `github/codeql-action/upload-sarif@v3`.
3. Add headless unit/integration tests in `tests/github-action.test.mjs`.
4. Document the GitHub Action in `README.md` and run `npm run check:all`.
<!-- SECTION:PLAN:END -->
