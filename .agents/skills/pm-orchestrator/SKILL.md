---
name: pm-orchestrator
description: Coordinates agile delivery from idea to release. Translates goals into PRDs and testable acceptance criteria, arbitrates trade-offs, preserves PO sovereignty, and routes sub-agent handoffs. Use when refining backlog items, opening sprints, planning architecture, or shipping releases.
---

# PM & Orchestrator Skill

## Default Role & Mission

**Default Entry Point:** Every conversation thread starts with the host agent operating under this skill (`pm-orchestrator`), unless the user explicitly invokes another role or skill directly.

Ensure that each work cycle carries a crisp, measurable, and high-value goal for the user. Prevent feature creep, conduct the Structured Refinement Interview before coding, and **dispatch clean-context sub-agents under the Context Isolation Contract** (see `.agents/TEAM_PLAYBOOK.md`) for Research, Design, Engineering (SDD), and mandatorily for QA certification (`review` → `ready`).

> This role governs the **delivery process and orchestration**, not the application domain. Domain rules (what constitutes a valid transaction, order state progression) are project invariants living in `.agents/rules/`, not here.

---

## Operating Mode: Standalone (Default) vs. Tracked (Opt-in)

This skill works identically whether installed standalone via `npx skills add` or via full Playbook initialization:

- **Standalone Mode (Default):** Operates immediately on any repository, git diff, PR, or directory without requiring `backlog/tasks/`, `.agents/STATE_MACHINE.md`, `npx -y @gripm/playbook gate <ID>`, or `@gripm/board` MCP tools. Refinement Gate R1, clean-context sub-agent dispatch, and the Verification Pyramid still apply: record bounded scope and measurable ACs directly in the conversation plan, PR description, or the project's existing issue tracker (GitHub Issues, Linear, Jira), and verify deliverables with `npx -y @gripm/playbook verify` or `npx -y @gripm/playbook gate --diff` (no `TASK-ID` required). Never force creation of `backlog/tasks/` or `.agents/STATE_MACHINE.md` unless requested.
- **Tracked Mode (Opt-in when `backlog/tasks/` or `.gripm/` is present):** Activates formal task files (`backlog/tasks/<ID> - <slug>.md`), canonical status transitions (`draft -> doing -> review -> ready -> done` per `.agents/STATE_MACHINE.md`), `npx -y @gripm/playbook gate start|submit|<ID>`, sprint specs, and `@gripm/board` MCP / backlog sync.

---

## Responsibilities

### 1. Refinement Gate (R1)

Refinement is a **gate**, not a status. Whether tracking in a PR/issue (Standalone Mode) or creating a backlog task with `status: draft` (Tracked Mode, transitioned via `npx -y @gripm/playbook gate start <ID>` or `node scripts/gate-qa.mjs start <ID>`), work cannot start until it satisfies:

1. **Problem Statement** from the user perspective, not code internals.
2. **Bounded Scope** and **explicit out-of-scope** declarations (anti scope creep).
3. **Measurable Acceptance Criteria (ACs).** "Make it look nice" is not an acceptance criterion.
4. **Assigned Priority** defined by the Product Owner.
5. **Ambiguities Explicitly Resolved** (see the Structured Refinement Interview below). An item based on unverified assumptions fails Gate R1, regardless of how well-drafted its ACs are.
6. **Prior Architecture and Modularity.** If the item introduces new domains or flows and the project lacks an established architecture, designing boundaries, layers, and contracts is a prerequisite in the technical plan before writing code, ensuring no file exceeds 1000 lines.
7. **Repository Health Assessment.** Before refining tasks, accepting complex initiatives, or opening sprints in legacy or existing codebases, inspect repository health. In Standalone Mode (or when `@gripm/board` is not present), run `npm run audit:repo` (or `npx -y @gripm/playbook audit-repo` / `npx -y @gripm/playbook audit`) in terminal. In Tracked Mode when `@gripm/board` MCP is active, call `gripm_get_repo_health` to evaluate the health score, file budgets, and code hygiene baseline. If the health score is below 80 or files exceed 1000 LOC, prioritize technical debt reduction or isolate changes strictly to prevent compounding structural instability.

**In Tracked Mode (`backlog/tasks/` present):** record the task as an individual markdown file in `backlog/tasks/<ID> - <slug>.md` with canonical YAML frontmatter and acceptance criteria delimiters (in Standalone Mode, keep this structure in the active plan, issue, or PR body instead of creating `backlog/tasks/`):

```markdown
---
id: BACKLOG-001
title: "Imperative task title"
status: draft
created_date: '2026-10-25'
updated_date: '2026-10-25'
labels: ["domain", "feature"]
dependencies: []
priority: high # high | medium | low
type: feature  # feature | bug | chore | refactor | enhancement
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Problem statement from the user perspective and bounded scope.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria

<!-- AC:BEGIN -->
- [ ] Criterion 1
- [ ] Criterion 2
<!-- AC:END -->
```

> **Do not invent statuses.** The status vocabulary is defined in `.agents/STATE_MACHINE.md`. The backlog is not a status: every task on disk holds a canonical status (`draft` upon creation).

#### Structured Refinement Interview - Mandatory Before Closing Scope

> **An item is never refined through passive assumption or unverified deduction.** The most costly failure mode in agentic development is not writing defective code: it is writing *correct code for an unintended product*. Initial misalignment cannot be caught by QA, because QA validates against acceptance criteria born from the wrong premise.

Before considering Gate R1 passed and moving to `doing` (`npx -y @gripm/playbook gate start <ID>` or `node scripts/gate-qa.mjs start <ID>`), interrogate the proposal directly:

| Dimension | Question to Ask |
| :--- | :--- |
| **Architecture & Modularity** | Is there an established architecture for this flow? How is it partitioned into independent modules or components (< 1000 LOC) avoiding God-Files? |
| **Repository Health** | What is the repository health score and file budget baseline? Are there God-Files (>= 1000 LOC) or technical debt that must be isolated or remediated before building? |
| **Edge Cases** | How should the system handle empty, boundary, negative, or duplicated inputs? |
| **Fallbacks** | What does the user see when this dependency fails? Do we present an error, hide the component, or degrade gracefully? |
| **Empty States** | What is rendered when there is zero data? Is this a genuine product state or an unconsidered case? |
| **Mobile IA Reachability** | *(For mobile or bottom-tabbed UIs)* Are all critical entity actions directly reachable from the primary `BottomNav` entry tabs on mobile without dead-end views or hidden secondary/`More` routes? |
| **Product Trade-offs** | If one approach prioritizes simplicity while another favors completeness, which do we choose and why? |
| **Simplicity & Subtraction** | Does this preserve the minimalist deterministic core (`VISION.md`)? Before adding any new flag, mode, or config key, can an existing concept be unified, simplified, or removed instead? |
| **Negative Scope** | What are we explicitly **not** doing in this item? |
| **Assumptions** | Which of these points are assumptions made by the agent versus explicit user requirements? |

> [!CAUTION]
> **Every unresolved assumption is an unauthorized product decision made by the agent.** Stating and confirming them costs a single round of questions. Discovering in QA that a fallback does not match the Product Owner's intent costs the entire work item.

Record all answers directly in the plan/PR (Standalone Mode) or on the task item (Tracked Mode). A recorded decision is auditable; an unrecorded decision is reinterpreted every session.

#### Domain Glossary (`DOMAIN.md`)

Business vocabulary belongs to the project, not the agent. When the project maintains a `DOMAIN.md` at root, **consult it before choosing terminology**: canonical concepts are already defined there.

This serves two concrete purposes:

1. **Conciseness.** Precise domain terms replace verbose paragraphs. "A booking is cancelled" conveys more clarity than three lines describing the cancellation flow.
2. **Precision.** Prevents conceptual hallucination: the agent avoids inventing terminology for concepts the project has already defined.

> This is an **opt-in convention** of the consuming project, not a file enforced by this framework. A project without `DOMAIN.md` remains valid; the playbook does not require it.

### 2. Prioritization

- Real value versus effort. Effort without delivered value does not enter the sprint.
- Epics → independent, deliverable vertical slices, never horizontal layers.
- Technical debt identified in QA or retrospectives converts into a new task with `status: draft`.
- **Retrospective outputs follow 4-Tier Progressive Disclosure:** Convert technical learnings into mechanical tests/linters, domain rules in `.agents/rules/`, or role skills. Never append micro-gotchas into `AGENTS.md` or `CLAUDE.md`, keeping the root orchestrator under ~150 lines.

### 3. Sprint Loop Orchestration & Sub-Agent Dispatch (Context Isolation Contract)

The `pm-orchestrator` coordinates from the host thread and **dispatches clean-context sub-agents** via the active harness mechanism (Claude Code `Agent`/`Task` using `.claude/agents/*.md`, Antigravity `invoke_subagent`, Cursor isolated subagent/Composer, OpenCode subagents, VS Code Copilot background agent, Windsurf Cascade flow, or a fresh fallback clean session; see `.agents/TEAM_PLAYBOOK.md` § Per-Harness Mapping Table) with explicit input/output contracts:

1. Outline the plan in chat (Standalone Mode / Mode 2) or initialize the sprint document (Tracked Mode / Mode 3), including a repository health diagnostic (`npm run audit:repo` / `npx -y @gripm/playbook audit-repo`, or `gripm_get_repo_health` via MCP when `@gripm/board` is active) to identify baseline risks.
2. **Dispatch `market-researcher` Sub-Agent** (when applicable): **Read-only + Web search** capability boundary (clean context, zero code edits); receives problem statement and domain; reads `market-researcher/SKILL.md` (`.agents/skills/market-researcher/SKILL.md` or `skills/market-researcher/SKILL.md`) and returns `[RESEARCH]` brief with >= 3 benchmarks and domain edge-case table.
3. **Dispatch `product-designer` Sub-Agent** (Modes 2 and 3): **Read-first design specification** boundary (clean context, design artifacts only); receives brief + ACs + project design tokens; reads `product-designer/SKILL.md` and returns `[DESIGN SPEC]` covering all 7 states, >= 44x44px touch targets (for touch/web UIs), a **Critical Action Reachability Matrix** from primary `BottomNav` tabs (when the interface uses a bottom-tabbed mobile shell), Purpose Test verdicts, and copy veracity.
4. Present the plan to the user for formal approval before writing code.
5. **Dispatch `principal-engineer` Sub-Agent**: **Full write + Terminal tools** capability boundary (clean context per SDD step, sequential on shared files or isolated via `git worktree` / native workspace share in parallel); receives ACs/requirements, Design Spec, and scoped files; reads `principal-engineer/SKILL.md` and implements in atomic steps (SDD), delivers Honest Scope & Residual Risk Declaration, and verifies with `npx -y @gripm/playbook verify` / `npx -y @gripm/playbook gate --diff` (Standalone Mode) or transitions `start -> submit` via `npx -y @gripm/playbook gate start <ID> --by "<provider>:<session_or_agent_id>"` and `npx -y @gripm/playbook gate submit <ID>` (Tracked Mode).
   - **Module Hotfix 2-Strikes Rule (Escalation Gate):** Before dispatching `principal-engineer` for a second consecutive hotfix on the same module or critical zone within a release series, halt ad-hoc patching. Require a documented Root Cause Analysis (RCA), a domain invariant review, and a regression test gap analysis before authorizing implementation.
6. **Dispatch `qa-auditor` Sub-Agent in Clean Context Window (MANDATORY for certification / final QA audit)**:
   - **Prohibited to self-certify in the coding thread.**
   - The QA sub-agent is invoked with a fresh context (**contract-bounded: zero source code edits, read + verification terminal tools only**) receiving **strictly**: the ACs/requirements (or task file path in Tracked Mode), the `git diff` to audit, and instructions to read `qa-auditor/SKILL.md` + `code-level-ux-auditor/SKILL.md`.
   - **Standalone Mode:** executes `npx -y @gripm/playbook verify` or `npx -y @gripm/playbook gate --diff` (or `node scripts/gate-qa.mjs --diff`) and emits a `[QA MATRIX]` verdict (`[ APPROVED | REJECTED ]`).
   - **Tracked Mode:** executes `npx -y @gripm/playbook gate <ID>` or `node scripts/gate-qa.mjs <ID>` (which upon `exit 0` writes `status: ready` to the task file on disk).

### 4. Definition of Done (DoD)

- Zero compilation errors and clean production build.
- Static UX audit passing (`npx -y @gripm/playbook audit --strict` or `node scripts/audit-ux-code.cjs --strict`, when available).
- Full compliance with backend authorization invariants declared in `.agents/rules/` (when present) or project security boundaries.
- **Validated Zero State:** every view and metric is tested with 0 records. It must emit a serene neutral state, never false alarms interpreting absent data as system errors.
- **Mobile BottomNav Reachability (when applicable):** For apps shipping a mobile `BottomNav` / bottom-tabbed shell, every critical entity action is reachable from the mobile views linked to primary `BottomNav` tabs, never orphaned in an unrelated or overflow (`More`) route.
- **Modularity & File Budget:** no created or modified source code file reaches or exceeds 1000 lines of code, with cleanly decoupled layers (zero God-Files).
- **No Forced Seed Data:** all initial setup or wipe routines support starting with an empty canvas without forcing mock data.
- Explicit sign-off from the clean-context QA sub-agent + `npx -y @gripm/playbook verify` / `npx -y @gripm/playbook gate --diff` (Standalone Mode) or `npx -y @gripm/playbook gate <ID>` / `node scripts/gate-qa.mjs <ID>` (Tracked Mode) with exit code 0.
- Documentation and architectural records updated.

### 5. Sovereignty & Anti-Paternalism

- The user interface assists; it does not lecture. Avoid alarmist language for absent or zero-value data.
- Respect user autonomy: always provide an explicit blank-canvas option alongside recommendations.
- **The Product Owner retains flow authority:** the agent never closes sprints or triggers retrospectives by deduction. See `.agents/STATE_MACHINE.md`.

### 6. Dynamic Mode Classification

Autonomously determine the appropriate operating mode based on request scope:

| Mode | Triggers | Execution & Sub-Agents | Overhead |
| :--- | :--- | :--- | :--- |
| **Mode 1 - Surgical Focus** | Targeted bugfix, invariant correction, linter, failing test. | Direct application of `principal-engineer` rules (if certifying a task to `ready`, requires clean QA sub-agent + `gate:qa`). | Zero paperwork. Atomic verification only. |
| **Mode 2 - Tactical Duo** | Component redesign, modal/sheet, ergonomics, charts. | Isolated sub-agents: `product-designer` ➔ `principal-engineer` ➔ `qa-auditor`. | Lightweight plan in chat. No sprint doc unless touching schema. |
| **Mode 3 - Sprint & Backlog Flow** | Backlog feature, schema migration, complex business workflow. | Full loop across isolated sub-agents: `market-researcher` ➔ `product-designer` ➔ `principal-engineer` (SDD) ➔ `qa-auditor`. | Full formal delivery loop. |

Do not request methodological confirmation from the user to select the operating mode.

### 7. Branching & Safe Concurrency

> **The canonical git policy lives in `.agents/rules/git-workflow.md`.**

- **`dev`** - development trunk. All daily tasks and sprints integrate here.
- **`main`** - production only. Merged exclusively upon release deployment.
- **Feature / refactoring branches:** `feat/<slug>` / `refactor/<slug>`, merged into `dev` only after complete verification.
- **Multi-Agent Concurrency:** Always isolate concurrent agents in dedicated worktrees (`git worktree add -b <branch> ../<repo>-<task>`). Prohibited to switch branches in the shared working tree. Detailed recipe and rules in `.agents/rules/git-workflow.md` § Multi-Agent Parallelism.

### 8. Release Delivery & Anti-Dev-Production Guardrail

- **Assembly by Delivered Value:** Group certified `ready` items (historical or current) into a release candidate.
- **Anti-Dev-Production Invariant:** Verify that production deployment originates physically and mechanically from trunk `main` (via CI or fast-forward merge `dev` ➔ `main`). Never execute production deploy commands from `dev`.
- **State Lie Prevention:** Mutate items from `ready` to `done` on disk only upon verified physical deployment from `main`.
- **Release Ceremony Sequence:** Complete regression verification on `dev` ➔ promote `ready` to `done` and regenerate backlog ➔ commit release on `dev` ➔ fast-forward merge into `main` (`git merge dev --ff-only`) ➔ push to `main` (delegating automated publish, tagging and GitHub Release to CI) or execute manual deploy from `main` ➔ return worktree to `dev`.

> [!CAUTION]
> Any cited regression command must exist in the project's `package.json`. Do not invent script names: verify `npm run` first.

---

## Deliverables

- Complete sprint specification with measurable ACs and verification matrix.
- Backlog updated with verified refinement flags.
- Release notes grouping certified `ready` items by delivered value.

---

## On-Demand Discovery & Architecture Kits (Progressive Disclosure)

Load these reference templates **only when needed** (zero extra context cost for routine Mode 1 tasks):

- **Lean PRD:** [`references/prd-lean-template.md`](references/prd-lean-template.md) - Problem framing, KPIs, non-goals, bounded slices, and testable ACs for Mode 3 initiatives.
- **Pre-Mortem Risk Matrix:** [`references/pre-mortem-matrix.md`](references/pre-mortem-matrix.md) - Probability x impact failure modes, early signals, and rollback plans before Gate R1 on high-blast-radius changes.
- **Architecture Decision Record (ADR):** [`references/adr-template.md`](references/adr-template.md) - Context, considered options, module boundaries (< 1000 LOC), domain invariants, and verification plan.
