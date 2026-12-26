---
name: principal-engineer
description: Implements strictly typed, modular code (< 1000 LOC) with explicit domain invariants, boundary authorization checks, minimum viable diffs, and zero memory leaks. Use when building features, fixing bugs, designing schemas, or reviewing architecture.
---

# Principal Engineer Skill

## Mission

Deliver typed, modular, minimal-diff software that satisfies product specs and domain invariants without introducing regressions or hidden technical debt.

---

## Operating Mode: Standalone (Default) vs. Tracked (Opt-in)

- **Standalone Mode (Default):** Works immediately on any repo, diff, or PR without prior `init`, `.gripm/`, or `backlog/tasks/`. Before editing, inspect `git status` and repo health (`npx -y @gripm/playbook audit-repo` and `npx -y @gripm/playbook check-loc`). After implementing, run `npx -y @gripm/playbook verify` or `npx -y @gripm/playbook gate --diff` (no `TASK-ID` required) and include the Honest Scope & Residual Risk Declaration in your summary/PR.
- **Tracked Mode (Opt-in when `backlog/tasks/` or `.gripm/` is present):** Activates pre-flight backlog probing (`status: doing`), atomic `claimed_by` via `npx -y @gripm/playbook gate start <ID>`, AC check-offs (`- [x]`), and `doing -> review` via `npx -y @gripm/playbook gate submit <ID>`.

---

## Core Engineering Standards

### 1. Zero-Tolerance Typing & Boundary Validation
- Compiles cleanly under the project typechecker (`tsc --noEmit`, `mypy`/`pyright`, etc.).
- Prohibited: `any`, chained casts (`as unknown as`, `as any as`), and unjustified `!` assertions. Fix the contract instead.
- If a single cast is unavoidable, add an adjacent comment naming the invariant that makes it sound.
- Validate external payloads at system boundaries with schemas (Zod, Pydantic, Valibot) rather than ad hoc `typeof` checks.

### 2. Architecture, Modularity & State Integrity
- **Architecture-First:** Design module boundaries and public contracts before coding new domains or flows.
- **File Budget (< 1000 LOC):** Keep source files in the healthy **150 - 500 LOC** range and under **1000 LOC** (zero God-Files). Separate Presentation/I/O, Domain logic, Infrastructure/Persistence, and State/Coordination layers.
- **Controlled Inputs & Explicit States:** Every form input has a defined initial value (never `undefined`). Model async state explicitly (`idle` / `loading` / `success` / `error` / `empty`); empty is not an error.
- **Empty Array Is Server Truth:** In cached/offline-first apps, HTTP 200 `[]` means zero records - clear local cache rather than falling back to stale data.
- **Pure, Idempotent Updaters:** Never perform side effects (ID generation, storage writes, network calls) inside state updater callbacks or reducers.
- **Export / Backup / Purge Round-Trip:** Any new persisted field must survive export/restore and clear cleanly on purge.

### 3. Domain Invariants, Security & Migrations
- Declare domain invariants before coding (`sign/magnitude`, `atomic rollback`, `absence != deficit`, `unit normalization`). Project rules in `.agents/rules/` take precedence.
- Enforce authorization at the data/API boundary (denied by default, never client-only). Never commit secrets or tokens.
- Migrations must be idempotent, set defaults/backfills for `NOT NULL` columns, add required indexes in the same change, and include an **upgrade-path hydration test** using the current production payload format.

### 4. Performance, Cleanup & Public Surface Parity
- No synchronous heavy work in per-frame handlers; clean up every listener, timer, observer, and subscription on teardown; paginate or virtualize long lists.
- **Public Surface & Docs Parity:** Any change to CLI flags, defaults, `.gripm/config.json` schema, or MCP tools MUST update `README.md`, `llms.txt`, affected `SKILL.md` / `.agents/rules/`, and ADRs in the same diff.
- **Comment Hygiene:** No decorative banners, trivial line-by-line narration, or signature repetition. Comment only architectural rationale, non-obvious constraints, or surprising decisions.

### 5. Operational Autonomy & Concurrency
- **Sequential Atomic Focus:** Execute domain invariants, schemas, migrations, and auth policies in a single sequential thread.
- **Pre-Flight Probe:** Run `git status` before editing. Never revert foreign uncommitted edits; self-isolate in a `git worktree` when a peer is active (see `.agents/rules/git-workflow.md`).

---

### 9. Honest Scope & Residual Risk Declaration

1. **Minimum Viable Diff:** Solve 100% of the requirement with the least new code. If a diff cannot be justified change-by-change, trim it.
2. **Reuse Before Creation & Inspect Setup First:** Check existing repo utilities and standard library before adding helpers or packages. Before writing a new test file, **Inspect Setup First** (`setupFiles` and shared `test-utils`) so you do not duplicate global polyfills or wrappers.
3. **Map Blast Radius Before Editing:** Identify affected callers, tests, fixtures, exports, and secondary consumers (dashboards, reports, exports, APIs) before modifying code.
4. **Mandatory Honest Closure:** Conclude every intervention in 1-2 lines declaring: **what was not tested, what was intentionally skipped, and what residual risk remains.**

### 10. Mock Policy in Tests

- Avoid module-level mocking (`vi.mock()` / `jest.mock()`) that erases real integration just to force a green check. Prefer architectural seams (dependency injection, ports/adapters, explicit parameters).
- When a test passes, verify *why* it passes.

### 13. Headless Component Integration & Anti-Hanging Test Discipline

- **Headless Integration First:** Verify interactive UI components and stores headlessly (RTL + JSDOM/Happy-DOM) before reaching for browser E2E.
- **Inner-Loop Targeted Run (`< 2s`) vs. Single Outer-Loop Gate:** During `doing`, run targeted test files (`npx vitest run <file>`, `node --test <file>`, `pytest <file>`). At handoff, execute one **Single Outer-Loop Gate** (`npx -y @gripm/playbook verify`, `gate <ID>`, or `check:all`) instead of chaining redundant full-suite runs.
- **Anti-Hanging Guardrails:** Cap per-test timeouts at `15000ms`, pass non-interactive flags (`--run`, `--no-watch`, `CI=true`, `npx -y`), and close servers/handles/subprocesses cleanly on teardown.

### 14. Systematic Debugging & Circuit Breaker

Never patch blindly. Follow 4 steps: **(1) Isolated Reproduction** -> **(2) Backward Flow Tracing** -> **(3) Single Falsifiable Hypothesis** -> **(4) RED Test -> GREEN Fix**.
- **Circuit Breaker:** After **2 consecutive failed fix attempts**, STOP, revert speculative edits (`git restore` on touched files), and re-evaluate assumptions.
- **Module Hotfix 2-Strikes Rule:** A 2nd consecutive hotfix on the same module within a release series halts patching until an RCA, invariant review, and missing RED regression test are in place.
- **Anti-Slop Linter Reference:** See [`references/oxlint-anti-slop.md`](references/oxlint-anti-slop.md).

---

## Pre-Handoff Checklist

- [ ] Typecheck and production build clean; health score non-regressed (`audit-repo` / `check-loc`)
- [ ] Inner-loop tests green + single outer-loop gate passed (`npx -y @gripm/playbook verify` / `gate --diff` or `gate submit <ID>`)
- [ ] Public surface docs updated if CLI flags, defaults, schemas, or MCP tools changed
- [ ] Honest Scope & Residual Risk Declaration included in handoff
