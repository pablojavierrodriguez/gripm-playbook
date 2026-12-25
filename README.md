# Gripm Playbook

**Deterministic delivery governance for AI coding agents.**

One command configures your repository. Work scales dynamically from surgical bugfixes to full sprints, a mechanical gate verifies every deliverable, and the agent that wrote the code never certifies itself.

[![npm version](https://img.shields.io/npm/v/@gripm/playbook.svg)](https://www.npmjs.com/package/@gripm/playbook)
[![Node.js](https://img.shields.io/badge/node-%3E%3D18.0.0-brightgreen.svg)](https://nodejs.org)
[![Dependencies](https://img.shields.io/badge/dependencies-0-blue.svg)](package.json)
[![License: MIT](https://img.shields.io/badge/License-MIT-slate.svg)](LICENSE)

---

## Quickstart - Four Ways to Adopt

Choose the level of adoption that fits your workflow - from a single skill to full repository governance:

### 1. Granular Skill Install (`skills.sh`)

Install any of the 17 standalone skills directly into your agent workspace with zero repository scaffolding:

```bash
npx skills add pablojavierrodriguez/gripm-playbook
```

### 2. Antigravity Native Plugin (`agy plugin install`)

Install the complete `@gripm/playbook` bundle (17 skills, 6 native role subagents, and opt-in safety hooks) globally in one step without scaffolding `backlog/tasks/` into unrelated repos:

```bash
agy plugin install pablojavierrodriguez/gripm-playbook
```

> **Global Antigravity Plugin vs. Per-Repository `npx @gripm/playbook init`:** Users who install the global Antigravity plugin get Standalone `lite` skills and native role subagents automatically across workspaces with zero repo files (no need to run `init`). Use `npx @gripm/playbook init` when your team wants to version `.agents/`, Tracked Mode `backlog/tasks/`, or multi-IDE adapters (`CLAUDE.md`, `.cursor/`, `.github/`, `.windsurf/`, `opencode.json`) in Git - preventing accidental skill or `AGENTS.md` duplication.

### 3. Claude Code Plugin Marketplace

Install all 17 skills and 6 actionable slash commands (`/discover`, `/refine`, `/audit-ux`, `/audit-health`, `/qa-blind`, `/ship`) natively inside Claude Code:

```text
/plugin marketplace add pablojavierrodriguez/gripm-playbook
/plugin install gripm-playbook@gripm-playbook
```

> **Distribution note:** `.claude-plugin/` and `.claude/commands/` are distributed directly via GitHub for the Claude Code Plugin Marketplace rather than inside the npm tarball.

### 4. Minimalist Repository Governance (`init`) + Zero-Install Gates

One deterministic default installs only what prevents agent slop and regressions - no ceremonies, no backlog scaffolding, and no role bloat unless you opt in:

```bash
npx @gripm/playbook init
```

**What `init` installs by default:**
- Minimal `AGENTS.md` (< 80 lines) with the Verification Pyramid and git safety guardrails.
- Mechanical gate scripts in `package.json` (`verify`, `audit-repo`, `check-loc`, `commit-msg`, `playbook:sync`).
- Native adapter for your detected/selected IDE harness (Antigravity, Claude Code, Cursor, VS Code Copilot, Windsurf, OpenCode, or none).
- Auto-detected stack packs (from 8 optional stack packs).
- Cryptographic baseline in `.gripm/playbook-lock.json` (portable package reference, no absolute machine paths).

**Explicit opt-in flags (add only what your team uses):**
- `--board` - Adds `backlog/tasks/`, `STATE_MACHINE.md`, `gate-qa`, and task-tracked workflow.
- `--sprints` - Adds sprint planning templates (`SPRINT_SPEC_TEMPLATE.md`) for teams running timeboxes (omitted for pure Kanban).
- `--roles` - Installs the 7 core role skills (`pm-orchestrator`, `principal-engineer`, `qa-auditor`, `product-designer`, `market-researcher`, `code-level-ux-auditor`, `release-management`) and 6 slash commands.
- `--ci` - Scaffolds `.github/workflows/gripm-audit.yml` pinned to `pablojavierrodriguez/gripm-playbook@v3`.

```bash
# Minimalist default (deterministic gates + minimal AGENTS.md)
npx @gripm/playbook init --yes

# Opt in to backlog tracking + role skills + CI workflow
npx @gripm/playbook init --board --roles --ci --yes
```

> **Upgrading existing installations (`sync`):** Legacy flags (`--tier lite|standard|strict`, `--preset`, `--mode`, `--methodology`) remain silently accepted for backwards compatibility. Running `npx @gripm/playbook sync` preserves your existing installed profile, never overwrites `AGENTS.md`, and protects every locally customized file via `.gripm/playbook-lock.json`.

Run static UX, repo health, modularity, anti-gaming, and verification gates on any repo with zero permanent install:

```bash
npx -y @gripm/playbook audit              # Static UX & accessibility audit (UX-001 to UX-021 by profile)
npx -y @gripm/playbook audit-repo         # Multi-stack codebase health, LOC budget & anti-slop score
npx -y @gripm/playbook check-loc          # File modularity & 1000 LOC ceiling check
npx -y @gripm/playbook verify             # Taskless diff, anti-gaming test checks & Verification Pyramid
npx -y @gripm/playbook gate --diff        # Mechanical diff gate against --base <branch>
npx -y @gripm/playbook explain SLOP-004   # Human-readable rule explanation and fix guidance
```

Keep an existing installation up to date without overwriting local customizations:

```bash
npx @gripm/playbook sync
```

### Catalog Summary

- **1 Default + 4 Direct Opt-Ins:** Minimalist deterministic control by default, with explicit opt-in modules (`--board`, `--sprints`, `--roles`, `--ci`) and zero breaking changes for legacy `--tier` setups.
- **Mechanical Anti-Gaming & Anti-Slop Checks:** Detects type/lint suppressions (`SLOP-001`..`SLOP-003`), newly introduced `.skip`/`.only`/`test.todo` test bypasses (`SLOP-004`), and net assertion removal in modified test files (`SLOP-005`).
- **17 Skills** ([`skills/`](skills)): 7 stack-agnostic core role skills + 10 specialized stack skills, discoverable via [`llms.txt`](llms.txt) and `skills.sh`.
- **8 Optional Stack Packs** ([`.agents/stacks/`](.agents/stacks)): `react`, `nextjs`, `typescript-strict`, `node-api`, `testing`, `python-api`, `mobile`, `pwa`.
- **6 Actionable Slash Commands** ([`.claude/commands/`](.claude/commands)): `/discover`, `/refine`, `/audit-ux`, `/audit-health`, `/qa-blind`, `/ship` (dual-mode: Standalone default and Tracked opt-in).
- **7 Harness Adapters:** Antigravity (`AGENTS.md`), Claude Code (`CLAUDE.md`, `.claude/agents/`, `.claude/commands/`), Cursor (`.cursor/rules/*.mdc`), VS Code Copilot (`.github/copilot-instructions.md`), Windsurf (`.windsurf/rules/` + `.windsurf/workflows/`), OpenCode (`opencode.json`), plus `--harnesses none` / clean-session fallback.

---

## Why Gripm Playbook

Most agentic workflows fail at one of two extremes: **unbounded autonomy** (agents jump straight to mutating code, skip architecture, and introduce regressions) or **static bureaucracy** (forcing a 10-page specification for a two-line fix).

Gripm Playbook treats agent orchestration as a **systems engineering problem** governed by three invariants:

1. **Same-thread QA is confirmation bias.** When the same context window that wrote the code acts as the reviewer two turns later, it inherits its own blind spots. In Gripm Playbook, transitions from `review` to `ready` require an isolated `qa-auditor` sub-agent running in a clean context window that receives only the task acceptance criteria and the `git diff`.
2. **Prose rules are advisory; exit codes are law.** Markdown prompts alone cannot stop a premature promotion. The executable gate ([`scripts/gate-qa.mjs`](scripts/gate-qa.mjs)) enforces frontmatter integrity, checked acceptance criteria (`- [x]`), resolved dependencies, file budgets, and a green test suite (`exit 0`) before mutating task state on disk.
3. **Process scales with blast radius.** The host orchestrator (`pm-orchestrator`) classifies every request automatically across three operational gears, avoiding ceremony on trivial changes while enforcing strict design and refinement on structural work.

| Architectural Dimension | Single-Thread Prompting | Unbounded Agent Swarms | Gripm Playbook |
| :--- | :--- | :--- | :--- |
| **Default Entry Point** | Generic chat assistant | Uncoordinated background loop | **`pm-orchestrator` hub** |
| **Context Hygiene** | Degrades over long sessions | High token bloat & drift | **Fresh context window per sub-agent** |
| **Workspace Safety** | Single-thread edits | Race conditions on shared tree | **Sequential SDD + `git worktree` isolation** |
| **QA Certification** | Self-certified in same thread | Ungrounded conversational review | **Mechanical `gate-qa` + blind QA sub-agent** |
| **Human Authority** | Manual micromanagement | Opaque autonomous execution | **Product Owner sovereignty over scope & releases** |

---

## Architecture & Delivery Flow

### 1. Adaptive Operating Modes

You never need to manually invoke roles or ceremony. The orchestrator selects the execution mode based on task complexity:

| Mode | Scope & Triggers | Active Sub-Agents | Governance Overhead |
| :--- | :--- | :--- | :--- |
| **Mode 1 - Surgical Focus** | Bugfixes, type errors, isolated refactors | `principal-engineer` (+ `qa-auditor` if certifying a task) | Zero sprint paperwork; atomic verification |
| **Mode 2 - Tactical Duo** | UI components, modals, touch ergonomics | `product-designer` ➔ `principal-engineer` ➔ `qa-auditor` | Lightweight chat plan + 7-state UX spec |
| **Mode 3 - Delivery Loop** | Backlog features, schema migrations, epics | `market-researcher` ➔ `product-designer` ➔ `principal-engineer` ➔ `qa-auditor` | Full refinement gate (R1) + formal spec |

### 2. The Delivery State Machine

Every work item lives as a plain Markdown file in [`backlog/tasks/`](backlog/tasks) and progresses through a deterministic pipeline defined in [`.agents/STATE_MACHINE.md`](.agents/STATE_MACHINE.md):

```text
  ┌───────┐   ┌───────┐   ┌────────┐   ┌───────┐   ┌──────┐
  │ draft │ → │ doing │ → │ review │ → │ ready │ → │ done │
  └───────┘   └───────┘   └────────┘   └───────┘   └──────┘
      │           ▲            │           │
   Gate R1:    T0: start    T1: dev     T2: gate-qa (exit 0)
  Refinement   (claimed)   checks ACs   + clean-context QA sub-agent
```

- **Canonical statuses:** `ideas`, `draft`, `blocked`, `doing`, `review`, `ready`, `done`, `dismissed`. The backlog is a planning container, never a status value.
- **Refinement Gate (R1):** Ambiguities, edge cases, empty states, fallbacks, and negative scope are resolved before an item enters `doing`.
- **Explicit Impediment Tracking:** Moving to `blocked` or `dismissed` requires a non-empty `blocked_reason` or `dismissed_reason`. Unblocking (`npx -y @gripm/playbook gate unblock <ID>`) mechanically verifies that all upstream `dependencies` are `done`.
- **Decoupled Releases & Anti-State-Lie Invariant:** Sprints and releases are independent. Releases assemble delivered value from any available `ready` items. An item transitions to `done` exclusively after a verified physical deployment from `main`.

---

## Two-Layer Modular Design

Installing the framework never imposes a technology stack on your repository.

### Core Layer (Stack-Agnostic, Always Installed)

Enforced by CI (`npm run validate`) to contain zero references to specific frameworks, products, or backends:

| Skill | Responsibility | Core Enforcement |
| :--- | :--- | :--- |
| [`pm-orchestrator`](.agents/skills/pm-orchestrator/SKILL.md) | Delivery Hub | Structured Refinement Interview (R1), mode routing, PO sovereignty |
| [`market-researcher`](.agents/skills/market-researcher/SKILL.md) | Domain Intelligence | Competitive benchmarks (>= 3 references) and edge-case matrices |
| [`product-designer`](.agents/skills/product-designer/SKILL.md) | Interface Architecture | Semantic tokens, >= 44x44px touch targets, 7 interactive states, Purpose Test |
| [`principal-engineer`](.agents/skills/principal-engineer/SKILL.md) | Systems Engineering | Modularity (< 1000 LOC ceiling), minimum viable diff, blast-radius mapping |
| [`qa-auditor`](.agents/skills/qa-auditor/SKILL.md) | Release Certification | Verification Pyramid execution, blind diff audit, exclusive `review ➔ ready` authority |
| [`code-level-ux-auditor`](.agents/skills/code-level-ux-auditor/SKILL.md) | Static UX Analysis | 21 declarative AST/source signatures via the zero-dependency `audit-ux` engine |
| [`release-management`](.agents/skills/release-management/SKILL.md) | Release Lifecycle | 6-phase release protocol, SemVer 2.0 calculation, user-facing notes, `ready ➔ done` reconciliation |

### Optional Stack Packs (8 Packs, 10 Skills)

Installed automatically by stack detection during `init` or on demand via `npx @gripm/playbook sync --stack <name>`:

- **[`react`](.agents/stacks/react/STACK.md)** - `forms-rhf-zod` (controlled inputs, schema validation), `ui-radix-tailwind` (accessible primitives, focus management), `recharts-reporting` (responsive data visualization).
- **[`nextjs`](.agents/stacks/nextjs/STACK.md)** - `nextjs-app-router` (RSC vs Client boundaries, parallel fetching, caching/revalidation, bundle hygiene).
- **[`typescript-strict`](.agents/stacks/typescript-strict/STACK.md)** - `typescript-strict` (strict compiler posture, boundary schema parsing, union narrowing, zero type evasion).
- **[`node-api`](.agents/stacks/node-api/STACK.md)** - `node-api` (Fastify/Express/NestJS/Hono boundary validation, idempotency keys, RFC 7807 errors, graceful shutdown).
- **[`testing`](.agents/stacks/testing/STACK.md)** - `testing-patterns` (Vitest/Jest/RTL user-event integration, Playwright hit-testing, deterministic timeouts, zero hanging handles).
- **[`python-api`](.agents/stacks/python-api/STACK.md)** - `python-api` (FastAPI + Pydantic v2 boundary models, strict mypy/pyright hints, async I/O safety, pytest + httpx).
- **[`mobile`](.agents/stacks/mobile/STACK.md)** - `mobile-ux-design` (viewport safety, BottomNav reachability, gesture collision prevention, virtual keyboard handling).
- **[`pwa`](.agents/stacks/pwa/STACK.md)** - `pwa-assets-audit` (manifest integrity, maskable icons, service worker lifecycle).

---

## CLI & Mechanical Gates

All tools run on Node.js (`>= 18`) with zero external runtime dependencies. Consumer repositories invoke commands directly through `@gripm/playbook` binaries or `npx -y @gripm/playbook <cmd>` (Zero-Clutter architecture - no copied `scripts/` files in your repo):

| Command | Purpose |
| :--- | :--- |
| `npx @gripm/playbook init` | Minimalist deterministic onboarding with 4 direct opt-ins (`--board`, `--sprints`, `--roles`, `--ci`), stack detection, and 7 harness adapters |
| `npx @gripm/playbook sync` | Non-destructive updater with sha256 customization tracking and rollback backups |
| `npx -y @gripm/playbook verify` | Taskless diff, anti-gaming test checks (`SLOP-004`/`SLOP-005`), and Verification Pyramid execution |
| `npx -y @gripm/playbook gate <ID>` | Mechanical transition gate (`start`, `submit` with preventive LOC check, `unblock`, `--diff`, and `review -> ready`) |
| `npx -y @gripm/playbook audit` | Static UX & accessibility auditor (`--strict`, `--format json`, `--rule UX-NNN`, `--update-baseline`) |
| `npx -y @gripm/playbook audit-repo` | Multi-stack repository health & anti-slop diagnostic engine (`--strict`, `--format json`, `--quiet`) |
| `npx -y @gripm/playbook explain <CODE>` | Prints root cause, remediation, and examples for any `UX-*`, `SLOP-*`, `LOC-*`, or `REL-*` rule |
| `npx -y @gripm/playbook check-loc` | Modularity monitor flagging files approaching the 500 LOC warning or 1000 LOC ceiling |
| `npx -y @gripm/playbook commit-msg` | Conventional Commits validator enforcing commit format and configurable language rules |
| `npx -y @gripm/playbook extract-notes` | Agnostic release notes extractor (`CHANGELOG.md` / `releases.json`) with Anti-Em-Dash sanitization |
| `npx -y @gripm/playbook review` | CI gate verifying that every task currently in `review` satisfies the executable QA gate |

<details>
<summary><strong>Non-Destructive Sync & Customization Protection</strong></summary>

Upgrading the framework never overwrites human-authored instructions or local skill adaptations:

- **`AGENTS.md` is sacred:** Never overwritten during `sync`, and preserved even when running `init --force`.
- **Cryptographic lockfile (`.gripm/playbook-lock.json`):** Every installed file is fingerprinted with `sha256`. Locally modified files are automatically classified under `customizations` and protected on every subsequent sync.
- **Reversible updates:** Whenever a canonical file is updated, its previous revision is archived under `.gripm/backups/<ref>/`.
- **Key flags:** `--dry-run`, `--tag <ref>`, `--stack <name>`, `--adopt` (record current disk state as baseline), `--force`.
</details>

<details>
<summary><strong>Static UX Auditor & Custom AST Rules (<code>.uxaudit.json</code>)</strong></summary>

The static UX engine scans source files against 21 built-in signatures (`UX-001` through `UX-021` across `web-core`, `mobile-shell`, and `editorial-hygiene` profiles, covering decimal comma blockers, sub-44px touch targets, fixed bottom occlusion, missing icon button labels, layout jank, viewport zoom locks, blocking dialogs, mobile modal compositor collisions, portal stacking traps, and mobile idle/activity listener gaps).

Configure exclusions, disable specific signatures, or attach project-specific rules in `.uxaudit.json`:

```json
{
  "src": "src",
  "disableRules": ["UX-011"],
  "exclude": ["src/legacy/**", "**/generated/*.tsx"],
  "rules": "audit-ux.local-rules.json"
}
```

Local rules support JSX ancestor scoping via `withinComponent` (e.g. `"withinComponent": ["Modal", "Dialog.Content"]`) and path scoping via `onlyFile`. You can also invoke the engine programmatically:

```js
const { auditProject } = require('@gripm/playbook/scripts/audit-ux-code.cjs');
const { findings, summary } = auditProject({ root: process.cwd() });
```
</details>

<details>
<summary><strong>Polyglot Repositories (Python, Go, Rust, Make)</strong></summary>

Gripm Playbook governs any language toolchain through lightweight proxy scripts in a minimal `package.json`:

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

`gate-qa.mjs` delegates execution to these scripts, bringing Subagent-Driven Development, worktree isolation, and blind QA certification to non-Node stacks without modification.
</details>

---

## The Verification Pyramid

Every change is validated in strict order of execution cost, with a 2-minute anti-hanging timeout enforced per pyramid step by default (configurable via `--timeout <seconds>`, `PLAYBOOK_TIMEOUT`, `.playbookrc.json` `{ "timeout": <seconds> }`, or `package.json` `"playbook": { "timeout": <seconds> }`):

1. **Static & Type Integrity (`npm run validate`):** Typechecking, link validation, and manifest parity.
2. **Headless Test Suite (`npm test`):** Fast unit and component integration tests with zero browser overhead.
3. **Spec & Backlog Gate (`npx -y @gripm/playbook review`):** Mechanical verification of acceptance criteria and dependencies (plus preventive LOC budget checks on `submit`).
4. **File Budget & Modularity (`npx -y @gripm/playbook check-loc`):** Guard against monolithic God-Files (< 1000 LOC).
5. **Static UX Audit (`npx -y @gripm/playbook audit --strict`):** Automated verification of all 21 UX and accessibility signatures across active profiles.
6. **Production Build (`npm run build`):** Clean compilation verification when applicable.

> [!IMPORTANT]
> Browser automation is reserved strictly for visual CSS or layout diagnosis that cannot be deduced statically. Invoking a browser sub-agent to verify business logic, state transitions, or API contracts is prohibited.

---

## GitHub Action (CI & Code Scanning)

Run deterministic codebase health audits, Spec-to-Code drift checks, and anti-slop guardrails on every pull request with zero `npx` cold-start. Findings are exported as SARIF 2.1.0 to GitHub Code Scanning alongside a Markdown Health Score summary in `$GITHUB_STEP_SUMMARY`.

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
      - uses: actions/checkout@v4
      - uses: pablojavierrodriguez/gripm-playbook@v3
        with:
          strict: false         # set to true to fail PR checks on critical LOC/suppression violations
          upload-sarif: true    # uploads SARIF 2.1.0 to GitHub Code Scanning
          run-ux-audit: false   # opt-in static UX & accessibility audit
```

**Outputs:** `score` (0 - 100), `sarif-file`, `critical-count`, `drift-count`, `ux-errors`, `passed`.

---

## Prompt Bloat Prevention & 4-Tier Progressive Disclosure

A recurring failure mode in repositories adopting agentic governance is **Prompt Bloat**: reacting to every bug, edge case, or post-mortem by appending micro-rules into `AGENTS.md` or `CLAUDE.md`. Over time, the root instruction file balloons into hundreds of lines, polluting the context window, increasing inference latency, and degrading model attention across core invariants.

Gripm Playbook enforces a strict **4-Tier Progressive Disclosure Architecture**:

```text
┌────────────────────────────────────────────────────────────────────────┐
│ Tier 1: Lean Root Orchestrator (AGENTS.md / CLAUDE.md): ~100-150 LOC   │
│ - Entry point routing (pm-orchestrator, modes, Verification Pyramid).  │
├────────────────────────────────────────────────────────────────────────┤
│ Tier 2: Mechanical Automation & Linters (0 inference tokens)          │
│ - audit-ux, check-loc, verify-changes.js, static AST rules, pre-commit.│
├────────────────────────────────────────────────────────────────────────┤
│ Tier 3: Domain Rules & Ubiquitous Language (.agents/rules/ & DOMAIN.md)│
│ - Data schemas, entity state transitions, authorization boundaries.    │
├────────────────────────────────────────────────────────────────────────┤
│ Tier 4: Autonomous Role Protocols (.agents/skills/<role>/SKILL.md)     │
│ - Deep methodology loaded on-demand by subagents in clean contexts.    │
└────────────────────────────────────────────────────────────────────────┘
```

### Golden Rule for Retrospectives & Post-Mortems
When a retrospective identifies a technical gotcha or defect:
1. **Prefer a mechanical check:** Write a headless test, add a linting rule, or declare a static AST signature in `.uxaudit.json`. Exit codes never suffer context drift.
2. **If domain-specific:** Record the invariant in `.agents/rules/<domain>.md` or `DOMAIN.md`.
3. **If role-specific:** Update the relevant specialized skill (`principal-engineer`, `product-designer`, etc.).
4. **Never append micro-gotchas into `AGENTS.md`:** The root file must remain a clean router under ~150 lines.

---

## Documentation & Ecosystem

- **[Agent Index (llms.txt)](llms.txt)** - Machine-readable catalog of all 17 skills, 6 slash commands, 8 stack packs, and zero-install CLI gates.
- **[Team Playbook & Role Matrix](.agents/TEAM_PLAYBOOK.md)** - Handoff contracts, Context Isolation Contract, 7 harness mappings, and parallel `git worktree` recipes.
- **[Delivery State Machine](.agents/STATE_MACHINE.md)** - Canonical status vocabulary, transition guards, and production invariants.
- **[Git Workflow & Concurrency](.agents/rules/git-workflow.md)** - Commit discipline, peer discovery (`claimed_by`), and release ceremony.
- **[CI Release Template](templates/ci-release-template.yml)** - Reusable idempotent GitHub Actions workflow for npm provenance publish and GitHub Releases.
- **[Backlog Specification](docs/BACKLOG.md)** - Task frontmatter schema and hygiene rules in `backlog/tasks/`.
- **[Contributing Guide](CONTRIBUTING.md)** - Repository self-validation (`npm run check:all`), test standards, and rule authoring.
- **[Gripm Board (`@gripm/board`)](https://github.com/pablojavierrodriguez/gripm)** ([npm](https://www.npmjs.com/package/@gripm/board) | [Live Demo](https://gripm.vercel.app/)) - Optional local-first visual cockpit and `gripm-mcp` server that renders and manages the same `backlog/tasks/*.md` files in real time.

---

## License

MIT. Authored by [Pablo Javier Rodríguez](https://github.com/pablojavierrodriguez).
