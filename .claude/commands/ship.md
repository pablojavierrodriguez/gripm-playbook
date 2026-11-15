---
description: Run pre-release verification, SemVer 2.0 calculation, user-facing release notes consolidation, and release checklist (Standalone or Tracked mode).
argument-hint: "[--dry-run | vX.Y.Z | target-branch]"
---

# /ship - Release Verification, SemVer & Ship Protocol

Target options: `$ARGUMENTS` (optional `--dry-run`, candidate SemVer version, or release scope).

## Read First

- `.agents/skills/release-management/SKILL.md`
- `.agents/rules/git-workflow.md`

## Non-Negotiable Release Invariants

- **Anti-State-Lie:** Never mark any task, issue, or release as `done` / deployed without a real, confirmed production deployment.
- **Anti-Dev-Production-Deploy:** Production deploys originate strictly from canonical trunk `main`, never from `dev` or feature branches.
- **User-Facing Notes & Standard Hyphens:** Public release notes describe customer value with zero internal task IDs (`PLAY-XXX`, `DEV-XXX`) in public headlines and zero unicode em-dashes or en-dashes (always use ` - `).
- **Human Authorization Gate:** Never execute `git commit`, `git tag`, or `git push` without explicit verbal confirmation from the user for each action.

## 6-Phase Execution Protocol

1. **Phase 0 - Pre-Cut Audit:** Inspect `git status --porcelain` (must be clean) and `git log main..dev --oneline` (or diffstat against release trunk).
2. **Phase 1 - Quality Gate:** Confirm the full Verification Pyramid passes green (`npx @gripm/playbook verify` plus project `check:all`, `test`, and `build` scripts).
3. **Phase 2 - SemVer 2.0 Calculation:** Compute `MAJOR`, `MINOR`, or `PATCH` strictly from delivered user-facing value.
4. **Phase 3 - User-Facing Release Notes:** Consolidate clear release notes (run `npx @gripm/playbook extract-notes` when `releases.json` or `RELEASE_NOTES.md` is used).
5. **Phase 4 - Canonical Git Flow (Ask Confirmation):** Present the exact `dev -> version commit -> merge main --ff-only -> git tag vX.Y.Z -> dev` commands and wait for explicit user approval before executing any git write.
6. **Phase 5 - Deploy Hook:** Execute the project production deploy command from `main` after confirmation.
7. **Phase 6 - Post-Deploy Reconciliation:** Update `CHANGELOG.md` / release records only after deployment succeeds.

## Operating Modes

- **Standalone Mode (Default - no `backlog/tasks/` required):**
  - Package verified commits/PRs on the release branch, tag the SemVer 2.0 release, run the deploy hook, and reconcile `CHANGELOG.md`, GitHub Releases, or external issue trackers without requiring `backlog/tasks/`.
- **Tracked Mode (Opt-in when `backlog/tasks/` or `.gripm/` is present):**
  - Assemble release scope exclusively from certified `status: ready` items in `backlog/tasks/` (enforcing `Production <= done`).
  - Only after real production deploy succeeds, transition packaged items `ready -> done` with `releasedAt: "vX.Y.Z"`, update `backlog/releases.json`, and run `npm run backlog:sync` (or `gripm_export_backlog`).
