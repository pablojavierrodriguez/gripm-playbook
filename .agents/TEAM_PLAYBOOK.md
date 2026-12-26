# Multi-Agent Team Playbook

Operational guide for coordinating specialized agent roles. Status vocabulary and transitions live exclusively in [STATE_MACHINE.md](STATE_MACHINE.md); git branching and worktree rules live in [rules/git-workflow.md](rules/git-workflow.md).

---

## Default Entry Point & Operating Modes

Every thread defaults to **[`pm-orchestrator`](skills/pm-orchestrator/SKILL.md)** unless the user invokes another role directly. Incoming work is routed automatically by blast radius:

| Track | Triggers | Topology | Overhead |
| :--- | :--- | :--- | :--- |
| **Mode 1: Surgical Focus** *(Fast-Track & Hygiene)* | Bugfixes, invariants, linter/hook fixes, CSS cleanup, failing tests. | [`principal-engineer`](skills/principal-engineer/SKILL.md) (+ clean-context [`qa-auditor`](skills/qa-auditor/SKILL.md) if certifying `review -> ready`). | Zero ceremony. Small `chore:` / `refactor:` hygiene commits do not need `backlog/tasks/*.md`; verify with `npx -y @gripm/playbook verify`. |
| **Mode 2: Tactical Duo** | UI components, modals/sheets, touch ergonomics. | [`product-designer`](skills/product-designer/SKILL.md) -> [`principal-engineer`](skills/principal-engineer/SKILL.md) -> [`qa-auditor`](skills/qa-auditor/SKILL.md). | Lightweight chat plan + 7-state UX spec. |
| **Mode 3: Delivery Flow** *(Kanban / optional Sprint)* | Major features, schema migrations, multi-module workflows. | [`market-researcher`](skills/market-researcher/SKILL.md) -> [`product-designer`](skills/product-designer/SKILL.md) -> [`principal-engineer`](skills/principal-engineer/SKILL.md) -> [`qa-auditor`](skills/qa-auditor/SKILL.md) -> [`release-management`](skills/release-management/SKILL.md). | Backlog task (and optional sprint spec only if using Scrum), full Verification Pyramid. |

---

## Sub-Agent Context Isolation & Handoff Contracts

> **"Orchestrate from the hub; isolate execution and verification in clean sub-agent contexts."**

A single thread that writes code and then reviews it inherits its own blind spots.

### Context Isolation Contract

Every delegated role MUST satisfy three invariants:
1. **Clean Input Context:** Runs in a fresh context window receiving only its Handoff Contract payload (no coder rationalization).
2. **Scoped Write Authority & Worktree Isolation:** Read-only roles (`market-researcher`, `qa-auditor`) never edit application source code; mutating roles (`principal-engineer`) run sequentially on shared files or in an isolated `git worktree`.
3. **Blind Verification Boundary:** The thread that wrote code NEVER certifies it. Certification requires the mechanical gate (`npx -y @gripm/playbook verify` or `gate <ID>`) plus a blind diff audit in an independent context.

### Sub-Agent Handoff Matrix

| Role | Isolation & Authority | Read First | Clean Input | Required Output |
| :--- | :--- | :--- | :--- | :--- |
| **Market Researcher** | Read-only + web search; fresh context | [`.agents/skills/market-researcher/SKILL.md`](skills/market-researcher/SKILL.md) | Problem statement + domain questions | `[RESEARCH]` brief (>= 3 benchmarks + edge-case table) |
| **Product Designer** | Design specs only; fresh context | [`.agents/skills/product-designer/SKILL.md`](skills/product-designer/SKILL.md) | Problem + ACs + tokens | `[DESIGN SPEC]` (tokens, >= 44x44px targets, 7 states) |
| **Principal Engineer** | Full write + terminal; fresh context per SDD step | [`.agents/skills/principal-engineer/SKILL.md`](skills/principal-engineer/SKILL.md) | Refined task/ACs + spec + scoped files | Modular code (< 1000 LOC), green local tests, Honest Scope & Residual Risk |
| **QA Auditor** *(never coder thread)* | Read + verification terminal only; zero code edits | [`.agents/skills/qa-auditor/SKILL.md`](skills/qa-auditor/SKILL.md) & [`.agents/skills/code-level-ux-auditor/SKILL.md`](skills/code-level-ux-auditor/SKILL.md) | Blind payload only: ACs + `git diff` + `verify` / `gate <ID>` | `[QA MATRIX]`: gate exit code + blind diff audit (`APPROVED` or `REJECTED` with `file:line`) |
| **Release Management** | Git + deploy from `main` trunk | [`.agents/skills/release-management/SKILL.md`](skills/release-management/SKILL.md) | `ready` items + `git log main..dev` + SemVer scope | Production deploy from `main`, SemVer tag, notes, `ready -> done` |

### 🔌 Per-Harness Mapping Table

| Harness / Runtime | Sub-Agent Dispatch | Native Entry Point | Parallel Write Isolation |
| :--- | :--- | :--- | :--- |
| **Claude Code** | `Agent` / `Task` via `.claude/agents/*.md` | `CLAUDE.md` + `.claude/agents/*.md` + `.agents/skills/` | `isolation: "worktree"` or `git worktree add` |
| **Antigravity** | `.agents/agents/*.md` custom subagents; `agy --agent pm-orchestrator` | `AGENTS.md` + `.agents/agents/*.md` + `.agents/skills/` | `Workspace: "share"` / `"branch"` or `git worktree add` |
| **Cursor** | Isolated subagent / Composer session | `.cursor/rules/*.mdc` + `AGENTS.md` | `git worktree add` |
| **OpenCode** | Native subagent session | `opencode.json` + `AGENTS.md` | `git worktree add` |
| **VS Code Copilot** | Background / workspace agent session | `.github/copilot-instructions.md` + `AGENTS.md` | `git worktree add` |
| **Windsurf** | Isolated Cascade session | `.windsurf/rules/playbook.md` + `AGENTS.md` | `git worktree add` |
| **Fallback Clean-Session Protocol** | Fresh chat thread or CLI session | `AGENTS.md` + `.agents/skills/<role>/SKILL.md` | `git worktree add -b <branch> ../<repo>-<task>` |

### 🟢 When to Parallelize vs. Stay Sequential

- **Parallelize:** Blind QA (`qa-auditor`), research (`market-researcher`), static UX/health audits (`code-level-ux-auditor`), and disjoint worktree tasks.
- **Keep Strictly Sequential (one writer at a time):** Domain invariants, shared state stores, database schemas/migrations, and core parsers/config engines.
- **Subagent-Driven Development (SDD):** For high-complexity Mode 3 tasks only, split work into atomic TDD steps, run one fresh `principal-engineer` per step, verify green before starting step N+1, and certify with a blind `qa-auditor`.

---

## Multi-Agent Concurrency & Worktree Safety

Before editing or switching branches, run `git status --porcelain` (and inspect `status: doing` tasks in Tracked Mode).
- Never run `git checkout .`, `git restore .`, or `git clean` on a shared tree with another agent's uncommitted changes.
- In Tracked Mode, stamp `claimed_by: "<provider>:<session_id>"` (e.g., `antigravity:<id>`, `claude-code:<id>`, `cursor:<id>`, `human:<user>`) on `status: doing` items.
- When a peer is active, self-isolate in a dedicated worktree (`git worktree add -b <branch> ../<repo>-<task>`). See [rules/git-workflow.md](rules/git-workflow.md) for the full worktree consolidation recipe.

---

## Core Operational Guardrails

- **No Silent Commits or Pushes:** Never run `git commit` or `git push` without explicit user authorization per action.
- **PO Sovereignty:** Never close a sprint or run a retrospective by deduction; wait for explicit PO instruction.
- **No State Lies:** `ready` is the developer finish line; `done` requires an actual production deployment from `main`.
- **Headless First:** Verify logic, state, and APIs headlessly via types, unit/integration tests, and static audits. Reserve browser automation for visual CSS/layout issues not statically deducible.
