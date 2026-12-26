---
name: release-management
description: Leads two-stage Pre-Deploy and Post-Deploy releases with SemVer 2.0, single-source user-facing notes, Go/No-Go brief, canonical main flow, GitHub Release adapters, post-deploy ready-to-done reconciliation, and playbook release audit. Use when cutting releases or shipping to production.
---

# Release Management Skill

## Mission and Delivery Authority

Ensure that production releases deliver verified business value, adhere strictly to Semantic Versioning (SemVer 2.0), maintain 100% user-facing communication quality, and preserve mechanical state integrity across the repository with minimal friction.

> **Delivery Authority:** In **Standalone Mode (Default)**, Release Management packages verified changes from `dev` / release branches, tags SemVer 2.0 releases, executes deploy hooks, publishes release notes, and verifies release parity without requiring `backlog/tasks/`. In **Tracked Mode (Opt-in when `backlog/tasks/` or `.gripm/` is present)**, moving tasks from `ready` to `done` belongs **exclusively to Release Management** (Product Owner + Scrum / Delivery Lead) **after** physical verification of a real production deployment (Transition T4), consuming items certified in clean-context QA per `.agents/TEAM_PLAYBOOK.md`. Marking an item `done` before an actual deployment is a state lie.

---

## Operating Mode: Standalone (Default) vs. Tracked (Opt-in)

This skill works identically whether installed standalone via `npx skills add` or via full Playbook initialization:

- **Standalone Mode (Default):** Runs the two-stage release protocol on any repository without requiring `backlog/tasks/`, `.agents/STATE_MACHINE.md`, or `@gripm/board` MCP tools. Pre-deploy inspects `git log main..dev`, runs `npx -y @gripm/playbook verify --base main --strict` alongside project tests/builds, calculates SemVer 2.0, updates the project's canonical notes source, and executes the `dev -> main` flow. Post-deploy verifies production, publishes GitHub Releases (optional), and runs `npx -y @gripm/playbook release audit`.
- **Tracked Mode (Opt-in when `backlog/tasks/` or `.gripm/` is present):** Adds post-deploy `ready -> done` backlog reconciliation with `releasedAt: "vX.Y.Z"` in a dedicated canonical commit (`docs(backlog): reconcile vX.Y.Z`) and mechanically proves `Production ⊆ done` via `npx -y @gripm/playbook release audit`.

---

## Single Source of Truth & Project Hooks (`.gripm/config.json`)

Every project chooses **one canonical release notes source** and derives everything else (in-app modals, GitHub Releases, generated changelogs) from it:

- `docs/RELEASE_NOTES.md` (single Markdown document)
- `CHANGELOG.md` (Keep a Changelog Markdown)
- `docs/releases/vX.Y.Z.md` (one Markdown file per release)
- `backlog/releases.json` (optional adapter when `@gripm/board` manages structured releases)

Never duplicate task-to-version mappings across separate manifests when `backlog/tasks/` is used: the canonical link is `releasedAt: "vX.Y.Z"` in each task's frontmatter.

Configure variable paths and hooks in `.gripm/config.json` under `release` (all fields are optional):

```json
{
  "release": {
    "notesSource": "docs/RELEASE_NOTES.md",
    "syncCommand": "npm run sync:release-notes",
    "backlogSyncCommand": "npm run backlog:sync",
    "reconcileCommand": "npm run release:reconcile",
    "baseBranch": "main"
  }
}
```

- **Graceful Auto-Detection:** If `.gripm/config.json` omits `release`, Playbook tooling auto-detects `backlog/releases.json`, `docs/RELEASE_NOTES.md`, `RELEASE_NOTES.md`, `CHANGELOG.md`, or `docs/releases/vX.Y.Z.md`, and skips unconfigured optional hooks (`syncCommand`, `backlogSyncCommand`, `reconcileCommand`) without failing.

---

## Non-Negotiable Release Invariants

1. **Anti-State-Lie Invariant (Real Deploy Mandatory):** No task, issue, or release record is marked `done` / released without a confirmed, successful production deployment. A local or staging build never justifies `done`.
2. **Production ⊆ `done` Invariant (Tracked Mode):** No feature, fix, or code artifact exists in production without its corresponding backlog item holding `status: done` and `releasedAt: "vX.Y.Z"`. Verified mechanically after every release with `npx -y @gripm/playbook release audit`.
3. **Prohibition of Version Bumping in Daily Tasks:** Version numbers in `package.json`, release manifests, or documentation are **never bumped during daily development tasks or feature commits**. Version calculation occurs exclusively during Stage 1 (Pre-Deploy).
4. **Decoupled Sprints and Releases:** Sprints and releases have **no 1:1 coupling**. Releases are packaged strictly by **delivered value**, with or without an active sprint.
5. **Anti-Dev-Production-Deploy Invariant:** Production deployments must originate physically and mechanically from the canonical trunk `main`, never from `dev` or feature branches.
6. **Anti-Em-Dash / Anti-AI Cliché Rule:** Never use unicode em-dash or en-dash in release titles, release notes, changelogs, UI copy, or documentation. Always use the standard hyphen with spaces (` - `). Enforced mechanically by `playbook extract-notes --check` and `playbook release audit` (`REL-004`).
7. **100% User-Facing Communication:** Public release notes describe user outcomes, improvements, and customer value. Internal tracking tokens (`DEV-XXX`, `PLAY-XXX`, `SPEC-XXX`) are prohibited from public release titles (enforced mechanically by `REL-005`) and discouraged in public bodies (`REL-006`).
8. **Explicit Human Authorization for Git Operations:** Commits, tags, and pushes require explicit verbal confirmation from the user for each action.
9. **Pure Release Commit Invariant & Post-Deploy Reconciliation Split:**
   - **Pre-Deploy Release Commit (`release(vX.Y.Z): prepare vX.Y.Z`):** Touches only version manifests (`package.json`, `package-lock.json`), the canonical release notes source + derived artifacts, and release SQL if applicable. Application/business logic changes and premature `done` transitions are forbidden. Legacy `chore(release): ...` remains supported for backwards compatibility.
   - **Post-Deploy Reconciliation Commit (`docs(backlog): reconcile vX.Y.Z` or `chore(release): reconcile vX.Y.Z`):** Executed strictly **after** physical production verification to move shipped items `ready -> done` with `releasedAt: "vX.Y.Z"` and run any configured `release.backlogSyncCommand`.
10. **Pre-Cut Go / No-Go Brief & Point of No Return:** Before creating the release commit or mutating `main`, present a concise Go / No-Go Brief declaring a Rollback Plan (frontend/package rollback + DB/local schema migration backward compatibility) and an explicit Point of No Return prior to irreversible steps.

---

## Two-Stage Operational Release Flow

```
═══════════════════════════════════════════════════════════════════════
 STAGE 1: PRE-DEPLOY (dev -> main)
═══════════════════════════════════════════════════════════════════════
  1. Hygiene & Scope Audit   (clean tree, git log main..dev, diffstat)
  2. Quality & Editorial Gate (Verification Pyramid + extract-notes --check)
  3. SemVer 2.0 + Single-Source Notes (+ optional release.syncCommand)
  4. Go / No-Go Brief        (Rollback Plan + Point of No Return)
  5. Pure Release Commit     (release(vX.Y.Z) -> ff merge main -> tag/push)
═══════════════════════════════════════════════════════════════════════
                         [ PHYSICAL DEPLOY BOUNDARY ]
═══════════════════════════════════════════════════════════════════════
 STAGE 2: POST-DEPLOY (after confirming production)
═══════════════════════════════════════════════════════════════════════
  6. Physical Deploy Verification (npm publish, deploy:prod, or CI/CD)
  7. GitHub Release (Optional)    (Local gh adapter or CI tag workflow)
  8. Backlog Reconciliation       (ready -> done + releasedAt -> commit)
  9. Mechanical Drift Audit       (playbook release audit -> green)
═══════════════════════════════════════════════════════════════════════
```

---

## Stage 1: Pre-Deploy (`dev` -> `main`)

### 1. Branch, PR & Tree Hygiene

```bash
git checkout dev
git pull origin dev
git status --porcelain        # Must be empty
git log main..dev --oneline
git diff main..dev --stat
gh pr list --state open       # Audit open PRs before cutting
```

Confirm every change in `main..dev` corresponds to verified work (and in Tracked Mode, certified `status: ready` tasks or grouped taskless `chore:` / `refactor:` Maintenance / Hygiene Lane commits verified via `playbook gate --diff` - summarize notable hygiene work concisely under "Maintenance" in release notes without treating taskless chores as missing tickets or state lies). Close stale PRs targeting `main`, decide whether pending Dependabot/chore PRs wait until after the release, and confirm the release PR (`dev -> main`) is **100% green on remote CI (including cross-platform & CodeQL checks)** *before* creating the `release(vX.Y.Z)` commit.

### 2. Quality & Editorial Gate (Verification Pyramid on `dev`)

A release cut is prohibited if any verification layer fails. Execute in order on `dev`:

```bash
npx -y @gripm/playbook verify --base main --strict
npm run validate              # or npx tsc --noEmit (0 errors)
npm audit --audit-level=critical  # or npm run audit:deps (0 critical SCA defects)
npm test                      # exit 0 across full suite
npx -y @gripm/playbook check-loc
npx -y @gripm/playbook audit --strict
npm run build
```

- **Consumer Cold-Start Smoke Check (Minor/Major):** Before cutting a Minor or Major release of a CLI or framework package, run a fresh temp-dir `init` + `audit`/`check` against the built package to verify clean exit (`code 0`), zero local machine path leaks (e.g. `/home/...`), and zero duplicate config keys.

*Abort Condition:* If any step fails, halt the release immediately and return actionable reports to engineering.

### 3. Objective SemVer 2.0 & Single-Source Release Notes

Determine the target version `vX.Y.Z` objectively from delivered user value:

| Change Severity | SemVer Increment | Trigger Criteria |
| :--- | :--- | :--- |
| **Major** | `X.0.0` | Breaking API changes, backward-incompatible schema migrations, removed deprecated endpoints, or foundational architectural shifts. |
| **Minor** | `X.Y.0` | New features, backward-compatible enhancements, additive API capabilities, or new UI views. |
| **Patch** | `X.Y.Z` | Bug fixes, security patches, performance optimizations, internal refactoring, copy edits, or documentation updates. |

Update **only** the project's canonical `release.notesSource` (e.g. `docs/RELEASE_NOTES.md`, `CHANGELOG.md`, `docs/releases/vX.Y.Z.md`, or `backlog/releases.json`):
- Lead with customer outcomes and benefits.
- Prohibited in public release titles: `v1.2.0 - Fix DEV-123 and PLAY-045`.
- Required standard: `v1.2.0 - Offline Sync Resilience and Filter Navigation`.
- Use standard hyphens with spaces (` - `), never em-dash or en-dash.
- **Structured `backlog/releases.json` Two-Stage Status Contract:** When `notesSource` is `backlog/releases.json`, insert the new release entry with `"status": "unreleased"` during Stage 1 (Pre-Deploy) so `backlog:check` passes while tasks remain `ready`; flip it to `"status": "released"` strictly in Stage 2 (Post-Deploy) alongside `ready -> done` reconciliation and regenerate `CHANGELOG.md`.
- If `release.syncCommand` is configured in `.gripm/config.json`, run it to regenerate derived artifacts.
- Validate editorial hygiene mechanically before committing:
  ```bash
  npx -y @gripm/playbook extract-notes vX.Y.Z --check
  ```

### 4. Pre-Cut Go / No-Go Brief (Mandatory Gate)

Before creating the release commit or mutating `main`, present a concise **Go / No-Go Brief** to the human PO and obtain explicit Go confirmation:

1. **Rollback Plan:**
   - **Frontend / Package Rollback:** Exact recovery procedure if production degrades (instant deployment rollback, `git revert`, or `npm deprecate` / `npm dist-tag`).
   - **DB / Local Schema Migration Backward Compatibility:** Confirm migrations in `main..dev` are additive and backward-compatible with `N-1`, or document the exact down-migration / fallback safeguard.
2. **Explicit Point of No Return:**
   - Declare the exact irreversible boundary (destructive DDL, `npm publish` registry immutability, or `git push origin main --tags`) and confirm all reversible checks are green before crossing it.

### 5. Canonical Git Flow (`dev` -> `main` - PR-First Gate)

1. Bump `package.json` (and `package-lock.json` if applicable) and stage only version manifests, canonical notes + derived artifacts, and release SQL if applicable (**do not** mark backlog tasks `done` yet).
2. Obtain **explicit verbal authorization** from the human PO for commit and push.
3. Create the pure release commit on `dev`, push `origin/dev`, and open the release PR (`dev -> main`):
   ```bash
   git add package.json package-lock.json <canonical-notes-and-derived-files>
   git commit -m "release(vX.Y.Z): prepare vX.Y.Z"
   git push origin dev
   gh pr create --base main --head dev --title "release(vX.Y.Z): prepare vX.Y.Z"
   ```
4. **Remote CI & Merge Gate:**
   - Wait for **100% green remote CI** on the PR (cross-platform matrix, smoke tests, CodeQL). Never push directly to `main` when a PR workflow exists.
   - Merge the PR into `main` only after green CI and explicit PO merge confirmation.
   - **Automated CI Release Pipelines:** Merging into `main` triggers CI publish and atomic tag + GitHub Release creation (Anti-Premature-Tagging Rule).
   - **Manual / CLI-Driven Pipelines (or repos without PR workflows):** Pull `origin/main` (or fast-forward `main` locally when no PR workflow exists), execute the deploy from `main`, then create and push the annotated tag if not tagged by CI:
     ```bash
     git checkout main && git pull origin main
     git tag -a vX.Y.Z -m "vX.Y.Z - Release title"
     git push origin main --tags
     ```

---

## Stage 2: Post-Deploy (After Confirming Production)

### 6. Physical Verification of Production Deployment

Execute the project deploy hook from `main` (or monitor the CI/CD pipeline triggered by `main`):

```bash
# Examples (project-specific):
npm publish               # Published libraries or CLI tools
npm run deploy:prod       # Web hosting, SaaS platforms, or production instances
```

> [!CAUTION]
> **Physical Verification Mandatory:** Confirm the deploy exited `0` and production responds healthy (live URL / npm registry version) before proceeding to Step 7 or Step 8. If deployment fails, items remain `ready`.

### 7. Optional GitHub Release Adapters

Choose the adapter that fits the repository (skip if GitHub Releases are not used):

- **Adapter A - Local CLI (`gh`, zero temporary files):**
  ```bash
  TITLE="$(npx -y @gripm/playbook extract-notes vX.Y.Z --title-only)"
  npx -y @gripm/playbook extract-notes vX.Y.Z --stdout | \
    gh release create vX.Y.Z --title "$TITLE" --notes-file - --latest
  ```
- **Adapter B - Automated CI (GitHub Actions on tag `v*`):**
  Trigger a workflow on `push: tags: ['v*']` that runs `npx -y @gripm/playbook extract-notes "${GITHUB_REF_NAME}" --stdout` (or reads the canonical `notesSource` directly) and publishes via `gh release create`.
- **Optional Post-Publish Check:** Confirm the GitHub Release exists for `vX.Y.Z` (`gh release view vX.Y.Z`) and contains no internal IDs in its title.

### 8. Post-Deploy Backlog Reconciliation (Tracked Mode)

Once production is physically verified:

1. Return to `dev` and fast-forward from `main`:
   ```bash
   git checkout dev
   git merge --ff-only main
   ```
2. Move all packaged tasks from `status: ready` to `status: done` with `releasedAt: "vX.Y.Z"` (or run configured `release.reconcileCommand`).
3. If `release.backlogSyncCommand` is configured in `.gripm/config.json`, run it (skip cleanly if absent).
4. Commit and push the canonical post-deploy reconciliation commit (with explicit user authorization):
   ```bash
   git commit -m "docs(backlog): reconcile vX.Y.Z"
   # (chore(release): reconcile vX.Y.Z is also accepted)
   git push origin dev
   ```
   *(In Standalone Mode, close or label linked external issues/PRs in GitHub Issues, Linear, or Jira with `vX.Y.Z`.)*

### 9. Mechanical Drift Audit (Mandatory Closing Gate)

Run the mechanical release auditor to prove `Production ⊆ done`, `Anti-State-Lie`, version parity, and editorial hygiene:

```bash
npx -y @gripm/playbook release audit
```

The audit verifies:
- `REL-001`: `package.json` version, latest semver tag on `main`, and latest entry in `notesSource` match.
- `REL-002`: Every `status: done` task declares `releasedAt` (and no non-`done` task declares `releasedAt`).
- `REL-003`: Zero tasks referenced in commits tagged on `main` remain in `ready` / `doing` / `review` (and flags older `ready` tasks as warnings or errors under `--strict`).
- `REL-004` / `REL-005` / `REL-006`: Zero unicode em/en-dashes and zero internal tracking IDs in public release titles.

---

## Operational Release Checklist

### Pre-Deploy (`dev` -> `main`)
- [ ] Working tree clean, `dev` synced, and `main..dev` range audited
- [ ] Verification Pyramid green on `dev` (`verify`, `validate`, `test`, `check-loc`, `audit --strict`, `build`) + Consumer Cold-Start Smoke Check (Minor/Major)
- [ ] SemVer 2.0 version calculated and canonical `notesSource` updated (plus `release.syncCommand` if configured)
- [ ] Editorial check green (`npx -y @gripm/playbook extract-notes vX.Y.Z --check`)
- [ ] Pre-Cut Go / No-Go Brief presented (Rollback Plan + migration compatibility + Point of No Return)
- [ ] Pure `release(vX.Y.Z)` commit pushed to `origin/dev`, PR `dev -> main` 100% green on remote CI, and merged to `main` with explicit PO confirmation

### Post-Deploy (after confirming production)
- [ ] Production deployment physically verified healthy from `main`
- [ ] GitHub Release published via Local (`gh`) or CI adapter (if applicable)
- [ ] Backlog reconciled (`ready -> done` + `releasedAt: "vX.Y.Z"` + optional `release.backlogSyncCommand`) and committed as `docs(backlog): reconcile vX.Y.Z`
- [ ] `npx -y @gripm/playbook release audit` exits `0` (proves `Production ⊆ done`)
