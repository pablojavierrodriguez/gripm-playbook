# Gripm Playbook

**Deterministic anti-slop gates for AI coding agents + clean-context QA.**

Zero-dependency Node.js CLI and GitHub Action that catch common AI coding shortcuts (`test.only`, deleted assertions, `as unknown as`, `@ts-ignore`, growing God-Files, broken doc paths) with real exit codes, plus optional agile role skills and Markdown backlog governance when you want them.

[![npm version](https://img.shields.io/npm/v/@gripm/playbook.svg)](https://www.npmjs.com/package/@gripm/playbook)
[![Node.js](https://img.shields.io/badge/node-%3E%3D18.0.0-brightgreen.svg)](https://nodejs.org)
[![Dependencies](https://img.shields.io/badge/dependencies-0-blue.svg)](package.json)
[![License: MIT](https://img.shields.io/badge/License-MIT-slate.svg)](LICENSE)

---

## Try It in 30 Seconds (Zero Install)

Run deterministic checks on any repository without installing or scaffolding anything:

```bash
npx -y @gripm/playbook verify              # Diff anti-slop, test integrity & Verification Pyramid
npx -y @gripm/playbook audit-repo          # Repo health score (0-100), LOC hotspots, suppressions & doc drift
npx -y @gripm/playbook audit-harness       # Instruction file & MCP bloat auditor (HARNESS-001..005)
npx -y @gripm/playbook hooks install       # Zero-token Git (pre-push) & Claude Code (Stop/TaskCompleted) hooks
npx -y @gripm/playbook check-loc           # File modularity check (< 1000 LOC, supports --ratchet)
npx -y @gripm/playbook audit               # UX & a11y audit: static code by default, or live browser with --url / --cmd
npx -y @gripm/playbook explain SLOP-004    # Offline explanation and fix guidance for any diagnostic code
```

---

## What Is Mechanically Enforced vs. Optional Model Guidance

Prose rules alone do not stop an agent from taking shortcuts. Gripm Playbook separates **mechanical checks** (enforced by exit codes in CLI and CI) from **optional workflow guidance** (Markdown skills read by the agent):

| Layer | What It Covers | How It Is Enforced |
| :--- | :--- | :--- |
| **Mechanical Gates (Core Default)** | `SLOP-001`..`SLOP-005` (casts, lint/type suppressions, `>= 1000 LOC`, `.skip`/`.only` in tracked or untracked tests, net assertion removal), `HARNESS-001`..`HARNESS-005` (instruction bloat, all-caps boosters, broken refs, MCP bloat, duplicate instruction files), `hooks install` (Git + Claude Code), `check-loc --ratchet`, `audit-ux --ratchet`, `DRIFT-001`..`DRIFT-004` (broken doc paths/scripts), `verify` (`VERIFY UNVERIFIED` fails closed when no code checks ran unless `--fast` or `--allow-unverified` is passed), Conventional Commits, GitHub Action SARIF. | **Deterministic exit codes** (`0` / `1`) in local CLI, Git/Claude hooks, and CI. |
| **Clean-Context QA & Backlog Gates (`--board` / `--roles`)** | `gate <ID>` checks task frontmatter, `- [x]` ACs, dependencies (`ready` or `done`), `claimed_by` anti-self-certification, and runs the Verification Pyramid before writing `status: ready`. Blind QA runs in a separate sub-agent context. | **Hybrid:** `gate <ID>` checks are mechanical; blind diff review and sub-agent dispatch depend on your AI harness. |
| **Agile Delivery Methodology (`--roles` / `--sprints`)** | Operating modes (Mode 1/2/3), Refinement Gate R1, 7 role skills, 6 slash commands, sprint templates, 6-phase release checklist. | **Advisory prose** loaded on demand by the model; opt-in only. |

---

## Getting Started (Minimalist Default + 4 Opt-In Modules)

Initialize deterministic controls in any repository:

```bash
npx @gripm/playbook init --yes
```

**What `init` installs by default (zero backlog scaffolding, zero role bloat):**
- Ultra-lean `AGENTS.md` (<= 45 lines, zero all-caps compliance boosters) tailored to your detected stack (omits UI/mobile rules on backend-only repos) that passes `audit-harness --strict` out of the box.
- Five deterministic scripts in `package.json`: `verify`, `audit:ux`, `audit:repo`, `check:loc`, `validate:commit` (uses `playbook <cmd>` if `@gripm/playbook` is installed locally, or `npx -y @gripm/playbook <cmd>` otherwise so `npm run verify` works immediately).
- Native adapter for your selected AI harness (`antigravity`, `claude` / `claude-code`, `cursor`, `copilot`, `windsurf`, `opencode`, or `none`).
- Auto-detected stack packs (from 8 optional packs).
- Portable `.gripm/playbook-lock.json` (sha256 fingerprints, no local absolute paths).

**Add optional modules only when your team needs them:**

```bash
npx @gripm/playbook init --board --yes                # Adds backlog/tasks/, STATE_MACHINE.md, .gripm/config.json, gate:qa, gate:review
npx @gripm/playbook init --sprints --yes              # Adds Scrum SPRINT_SPEC_TEMPLATE.md (default is pure Kanban)
npx @gripm/playbook init --roles --yes                # Installs the 7 core role skills + 6 slash commands
npx @gripm/playbook init --ci --yes                   # Generates .github/workflows/gripm-audit.yml (v3 Action + SARIF) + templates/ci-{pr,release}-template.yml
```

Keep an existing setup updated without overwriting `AGENTS.md` or local customizations:

```bash
npx @gripm/playbook sync
```

> **Offline / CI environments:** Generated scripts and hooks use pinned `npx -y @gripm/playbook@<version>` when the package is not installed locally (which fails closed without network access). For offline workflows or mirrored CI, install it as a local devDependency first: `npm i -D @gripm/playbook`.
>
> **Backwards compatibility:** Legacy flags (`--tier lite|standard|strict`, `--preset`, `--mode`, `--methodology`) remain silently accepted during `init` and `sync`.

---

## Other Installation Paths (No Repo Scaffolding)

### 1. Granular Skills (`skills.sh`)

```bash
npx skills add pablojavierrodriguez/gripm-playbook
```

### 2. Antigravity Native Plugin

Installs 17 skills, 6 native role subagents, and opt-in safety hooks globally without adding files to your repo:

```bash
agy plugin install pablojavierrodriguez/gripm-playbook
```

### 3. Claude Code Plugin Marketplace

Installs 17 skills and 6 slash commands (`/discover`, `/refine`, `/audit-ux`, `/audit-health`, `/qa-blind`, `/ship`):

```text
/plugin marketplace add pablojavierrodriguez/gripm-playbook
/plugin install gripm-playbook@gripm-playbook
```

---

## Anti-Slop & Anti-Gaming Checks (`SLOP-001`..`SLOP-005`)

Every `verify` and `gate --diff` run inspects both tracked diffs and newly created untracked files:

| Code | What It Catches | Blocking |
| :--- | :--- | :--- |
| `SLOP-001` | Chained type-evasion casts (`as unknown as`, `as any as`) in production code | Yes |
| `SLOP-002` | Newly added quality suppressions (`@ts-ignore`, `@ts-nocheck`, `eslint-disable`) in production code | Yes |
| `SLOP-003` | File modularity ceiling violations (`>= 1000 LOC`, or growing an oversized file) | Advisory (`--strict` blocks) |
| `SLOP-004` | Newly added `.skip`, `.only`, `xit`, `fit`, `test.todo`, `it.todo` in modified or untracked test files | Yes |
| `SLOP-005` | Net assertion removal (`removed > added`) in modified test files | Yes |

`verify` also distinguishes real verification from empty passes: if `validate`/`typecheck`, `test`, and `build` are all skipped, it reports `VERIFY UNVERIFIED` and fails closed with `GATE-010` (use `--fast` for static-only diff checks, or `--allow-unverified` when static checks pass and no code scripts exist yet).

---

## CLI Reference

All commands run on Node.js (`>= 18`) with zero runtime dependencies. Every audit/check/gate command supports `--json` (and `--format json`) and `--strict`:

| Area | Command | Purpose |
| :--- | :--- | :--- |
| **Setup & Hooks** | `npx @gripm/playbook init` | Minimalist onboarding with 4 opt-in flags (`--board`, `--sprints`, `--roles`, `--ci`) and 7 harness adapters |
| | `npx @gripm/playbook sync` | Non-destructive updater with sha256 customization protection and `.gripm/backups/` rollback |
| | `npx -y @gripm/playbook hooks <action>` | Install, inspect (`status --json`), `uninstall`, or `run` zero-token Git (`pre-push`) and Claude Code (`Stop`/`TaskCompleted`) hooks |
| **Verification** | `npx -y @gripm/playbook verify` | **Default (no backlog):** diff anti-slop, test-integrity (`SLOP-004`/`SLOP-005`), zero-test guard, and Verification Pyramid |
| | `npx -y @gripm/playbook gate <ID>` | **Backlog mode:** task gate (`start`, `submit`, `unblock`, `--solo`, and `review -> ready` certification) |
| | `npx -y @gripm/playbook review` | CI batch gate verifying all backlog tasks currently in `review` |
| **Audits** | `npx -y @gripm/playbook audit` | UX & a11y audit: static code (`UX-001`..`UX-021`) by default, or live browser (`--url` / `--cmd --port`, `360x800`, `375x812`, `1280x800`, `--screenshots`, `--ratchet`, `--json`) |
| | `npx -y @gripm/playbook audit-repo` | Codebase health score (0-100), near-ceiling LOC (`>= 800`), suppressions, and Spec-to-Code Drift (`--json`, `--sarif`) |
| | `npx -y @gripm/playbook audit-harness` | Instruction file (`AGENTS.md`, `CLAUDE.md`, `.cursorrules`, Copilot) and MCP config bloat auditor (`HARNESS-001`..`HARNESS-005`) |
| | `npx -y @gripm/playbook check-loc` | File modularity monitor (`< 1000 LOC`) with `--update-baseline` and `--ratchet` debt lock |
| **Release & Utils** | `npx -y @gripm/playbook release <action>` | Release governance (`audit` for version parity/drift, `extract` for release notes) |
| | `npx -y @gripm/playbook extract-notes` | Shortcut for `release extract` (`CHANGELOG.md` / `docs/releases/`) with Anti-Em-Dash validation |
| | `npx -y @gripm/playbook commit-msg` | Conventional Commits validator with configurable language rules |
| | `npx -y @gripm/playbook explain <CODE>` | Offline root cause and fix guidance for any `GATE-*`, `SLOP-*`, `DRIFT-*`, or `HARNESS-*` code |
| | `npx -y @gripm/playbook help` | Print grouped CLI usage summary and command examples |

---

## GitHub Action (CI & SARIF Code Scanning)

```yaml
name: Gripm Playbook Audit

on:
  pull_request:
  push:
    branches: [main]

permissions:
  contents: read
  security-events: write

jobs:
  audit:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v5
      - uses: pablojavierrodriguez/gripm-playbook@v3
        with:
          strict: false         # true fails PRs on critical LOC/suppression violations
          upload-sarif: true    # uploads SARIF 2.1.0 to GitHub Code Scanning
          run-ux-audit: false   # opt-in static UX & accessibility audit
```

**Outputs:** `score` (0-100), `sarif-file`, `critical-count`, `drift-count`, `ux-errors`, `passed`.

---

## Optional Modules: Roles, Stack Packs & Tracked Delivery

When you opt into `--board` or `--roles`, Gripm Playbook adds structured delivery without forcing ceremonies on small fixes:

- **7 Core Role Skills** ([`skills/`](skills)): `pm-orchestrator`, `market-researcher`, `product-designer`, `principal-engineer`, `qa-auditor`, `code-level-ux-auditor`, `release-management`.
- **8 Stack Packs (10 Skills)** ([`.agents/stacks/`](.agents/stacks)): `react`, `nextjs`, `typescript-strict`, `node-api`, `testing`, `python-api`, `mobile`, `pwa`.
- **Delivery State Machine** ([`.agents/STATE_MACHINE.md`](.agents/STATE_MACHINE.md)): `draft -> doing -> review -> ready -> done` (plus `ideas`, `blocked`, `dismissed`). `ready` is the developer/QA finish line; `done` requires an actual production deployment from `main`. Dependencies must be `ready` or `done` before starting or unblocking.
- **Maintenance / Hygiene Lane:** Small non-behavioral `chore:` / `refactor:` changes ship via `verify` / `gate --diff` without throwaway `backlog/tasks/*.md` micro-tickets.

<details>
<summary><strong>Polyglot Repositories (Python, Go, Rust, Make)</strong></summary>

`verify` and `gate` delegate to standard `package.json` scripts (`validate` / `typecheck` / `lint` / `check`, `test`, `build`):

```json
{
  "name": "service-repo",
  "private": true,
  "scripts": {
    "validate": "golangci-lint run",
    "test": "go test ./...",
    "build": "go build -v ./..."
  }
}
```
</details>

<details>
<summary><strong>Custom Static UX Rules (<code>.uxaudit.json</code>)</strong></summary>

```json
{
  "src": "src",
  "disableRules": ["UX-011"],
  "exclude": ["src/legacy/**", "**/generated/*.tsx"],
  "rules": "audit-ux.local-rules.json"
}
```
</details>

---

## Documentation & Ecosystem

- **[Agent Index (llms.txt)](llms.txt)** - Machine-readable catalog of all 17 skills, 6 slash commands, 8 stack packs, and CLI gates.
- **[Team Playbook & Role Matrix](.agents/TEAM_PLAYBOOK.md)** - Context Isolation Contract, 7 harness mappings, and parallel `git worktree` safety.
- **[Delivery State Machine](.agents/STATE_MACHINE.md)** - Canonical status vocabulary, transition guards, and production invariants.
- **[Git Workflow & Concurrency](.agents/rules/git-workflow.md)** - Commit discipline, peer discovery, and PR-first release protocol.
- **[Backlog Specification](docs/BACKLOG.md)** - Task frontmatter schema in `backlog/tasks/`.
- **[Contributing Guide](CONTRIBUTING.md)** - Self-validation (`npm run check:all`) and testing standards.
- **[Gripm Board (`@gripm/board`)](https://github.com/pablojavierrodriguez/gripm)** ([npm](https://www.npmjs.com/package/@gripm/board) | [Live Demo](https://gripm.vercel.app/)) - Optional local-first visual Kanban board and `gripm-mcp` server for `backlog/tasks/*.md`.

## License

MIT. Authored by [Pablo Javier Rodríguez](https://github.com/pablojavierrodriguez).
