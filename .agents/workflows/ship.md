---
description: Run two-stage Pre-Deploy and Post-Deploy release verification, SemVer 2.0 calculation, single-source release notes, GitHub Release publishing, and mechanical drift audit (Standalone or Tracked mode).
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
- **Single-Source User-Facing Notes & Standard Hyphens:** Maintain one canonical `release.notesSource` (configured in `.gripm/config.json` or auto-detected). Public release titles must have zero internal task IDs (`PLAY-XXX`, `DEV-XXX`) and zero unicode em-dashes or en-dashes (always use ` - `).
- **Pure Release Commit + Post-Deploy Reconciliation Split:** `release(vX.Y.Z): prepare vX.Y.Z` touches only version manifests, canonical release notes + derived artifacts, and release SQL if applicable (zero app logic and zero premature `done` transitions). Post-deploy reconciliation lives in its own canonical commit: `docs(backlog): reconcile vX.Y.Z`.
- **Pre-Cut Go / No-Go Brief:** Before creating the release commit, declare a Rollback Plan (frontend/package rollback and DB/local schema migration backward compatibility) and an explicit Point of No Return prior to irreversible steps (destructive DDL, `npm publish`, or `git push origin main --tags`).
- **Human Authorization Gate:** Never execute `git commit`, `git tag`, or `git push` without explicit verbal confirmation from the user for each action.

## Two-Stage Execution Protocol

### Stage 1: Pre-Deploy (`dev` -> `main`)

1. **Hygiene & Scope Audit:** Inspect `git status --porcelain` (must be clean) and `git log main..dev --oneline` / diffstat.
2. **Quality & Editorial Gate:** Confirm the full Verification Pyramid passes green (`npx -y @gripm/playbook verify --base main --strict` plus project `validate`, `test`, `check-loc`, `audit --strict`, and `build`).
3. **SemVer 2.0 & Single-Source Notes:** Compute `MAJOR`, `MINOR`, or `PATCH` from delivered user value, update the canonical `notesSource` (plus `release.syncCommand` if configured in `.gripm/config.json`), and validate with `npx -y @gripm/playbook extract-notes vX.Y.Z --check`.
4. **Pre-Cut Go / No-Go Brief:** Present the Rollback Plan (frontend/package rollback + DB/local schema migration backward compatibility) and explicit Point of No Return, and wait for explicit Go approval.
5. **Pure Release Commit & Main Integration (Ask Confirmation):** Present exact `dev -> release(vX.Y.Z) pure commit -> merge main --ff-only -> push/tag` commands and wait for explicit user confirmation.

### Stage 2: Post-Deploy (After Confirming Production)

6. **Physical Deploy Verification:** Execute the project production deploy hook from `main` (or verify CI/CD rollout) and confirm production is healthy.
7. **Optional GitHub Release:** Publish via Local `gh` adapter (`npx -y @gripm/playbook extract-notes vX.Y.Z --stdout | gh release create vX.Y.Z --title "$TITLE" --notes-file - --latest`) or CI tag workflow.
8. **Post-Deploy Reconciliation:**
   - **Standalone Mode (Default):** Close or label linked external issues/PRs with `vX.Y.Z`.
   - **Tracked Mode (`backlog/tasks/` present):** Transition packaged items `ready -> done` with `releasedAt: "vX.Y.Z"`, run configured `release.backlogSyncCommand` (if any), and commit as `docs(backlog): reconcile vX.Y.Z`.
9. **Mechanical Drift Audit:** Run `npx -y @gripm/playbook release audit` and confirm exit code `0` (`Production ⊆ done`, `Anti-State-Lie`, version parity, and editorial hygiene).
