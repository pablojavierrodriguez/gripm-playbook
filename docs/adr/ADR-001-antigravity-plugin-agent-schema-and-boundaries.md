# ADR-001: Enforce Non-Circular Antigravity Agent Schema Validation, Portable Plugin Read-First Paths, and Hardened PreToolUse Boundaries

- **Date:** `2026-12-02`
- **Status:** `Accepted`
- **Owners:** `Principal Engineer / PO`
- **Related Work:** `PLAY-101`, `PLAY-095`, `PLAY-096`, `PLAY-097`, `PLAY-100`

---

## 1. Context & Forces

The `@gripm/playbook` repository ships both a per-repository CLI initializer (`npx @gripm/playbook init`) and a global Antigravity Marketplace plugin (`plugin.json`, `agents/*.md`, `skills/*/SKILL.md`, `hooks.json`). During pre-release auditing of v3.0.0, four structural defects surfaced:

- **Current State:**
  1. `scripts/lib/antigravity-agents.mjs` rendered `commandExecutionPolicy: none` for `market-researcher` and `product-designer`, which is outside Antigravity's valid enum (`off | auto | eager | sandbox`), causing Antigravity to silently drop both subagents at load time.
  2. `scripts/lib/antigravity-plugin.mjs` only checked byte-for-byte parity between `agents/*.md` and `renderAntigravityAgents()`. Because the validator trusted the renderer's own output as the source of truth, schema bugs in the renderer passed CI undetected (circular validation).
  3. Bundled global plugin agents (`agents/*.md`, `tier: lite`) instructed agents to read `.agents/skills/.../SKILL.md` and `AGENTS.md`, which do not exist in uninitialized consumer workspaces. Additionally, `pm-orchestrator` omitted `ask_question`, `manage_subagents`, and `search_web` from its `tools` list.
  4. `hooks/pre-tool-use.mjs` relied on a regex that only allowed single-letter short flags before `git push` (bypassed by `git --no-pager push` or `git --git-dir=.git push`) and did not guard `git commit`.
- **Constraints:**
  - Zero external runtime dependencies in CLI scripts and hooks (`node ./hooks/*.mjs` must stay < 100 LOC and execute in < 100 ms).
  - Strict modularity ceiling (< 500 LOC preferred, < 1000 LOC hard limit).
  - Full backwards compatibility for per-repo `renderAntigravityAgents()` callers (`init`/`sync` targeting `.agents/agents/*.md`).
  - Zero Unicode em-dash or en-dash characters across manifests, agents, hooks, and documentation.

---

## 2. Decision Drivers

1. **Non-Circular Verification:** Schema validation must parse and verify `agents/*.md` on disk independently from the template renderer so a broken template cannot validate itself.
2. **Runtime Portability:** Global plugin agents must work cleanly in workspaces with zero `.agents/` or `AGENTS.md` files, while per-repo initialized agents continue referencing local `.agents/` paths.
3. **Defense-in-Depth Safety Gate:** The opt-in `PreToolUse` hook must block both `git push` and `git commit` regardless of short or long git global flags, without false positives on safe commands.
4. **Operational Simplicity:** Pure Node.js standard library implementation with zero third-party YAML or shell-parser dependencies.

---

## 3. Considered Options

| Option | Summary | Pros | Cons | Migration / Maintenance Cost |
| :--- | :--- | :--- | :--- | :--- |
| **Option A** | Fix `commandExecutionPolicy: off` only and extend the `PreToolUse` regex | Minimal diff, fast to patch | Leaves circular validation intact, keeps brittle regex flag matching, and breaks standalone plugin `Read First` paths | Low upfront, high regression risk |
| **Option B** | Add independent frontmatter schema validation in `antigravity-plugin.mjs`, add `{ plugin }` mode to `renderAntigravityAgents()`, and use a lightweight segment/flag tokenizer in `hooks/pre-tool-use.mjs` guarding `git push`, `git commit`, and `deploy:prod` | Breaks circular validation, keeps `init`/`sync` backwards-compatible, eliminates git flag bypasses, zero external deps | Slightly more code in `antigravity-plugin.mjs` and `pre-tool-use.mjs` (both well within LOC limits) | Low |
| **Option C** | Introduce `js-yaml` + `shell-quote` dependencies and split plugin agent templates into a separate manual directory | Full YAML/POSIX parser coverage | Violates zero-dependency constraint and creates manual template drift between per-repo and plugin agents | High |

---

## 4. Decision

- **Chosen Option:** `Option B` - Independent frontmatter validation, `{ plugin }` rendering mode, and token-based `PreToolUse` git guard.
- **Module Boundaries & Public API:**
  - `scripts/lib/antigravity-agents.mjs`: Pure template renderer. Uses `commandExecutionPolicy: off` for read-only subagents (`product-designer`, `market-researcher`), grants `pm-orchestrator` the orchestration toolset (`ask_question`, `manage_subagents`, `search_web`), and accepts `{ plugin = false }` to switch `## Read First` between bundled skill references (`plugin: true`) and per-repo `.agents/` paths (`plugin: false`).
  - `scripts/lib/antigravity-plugin.mjs`: Plugin packager and validator. Passes `plugin: true` in `getAntigravityPluginAgents()` and runs `validateAgentFrontmatter()` inside `checkAntigravityPluginParity()` against every `agents/*.md` file on disk.
  - `hooks/pre-tool-use.mjs`: Opt-in `PreToolUse` safety gate (< 100 LOC). Tokenizes shell segments respecting quotes, resolves git global flags (both short and long, value-taking and boolean), and emits `{ decision: "force_ask" }` on `git push`, `git commit`, and `deploy:prod`.

---

## 5. Domain Invariants & Security Boundaries

- `Invariant:` Every bundled `agents/*.md` file MUST contain closed YAML frontmatter with kebab-case `name` matching the filename stem, non-empty `description`, strict boolean `mainAgent`/`subagent`, `model` in `inherit | flash | pro`, `commandExecutionPolicy` in `off | auto | eager | sandbox`, non-empty valid `tools`, and non-empty `skills` where every skill resolves to `skills/<name>/SKILL.md`.
- `Invariant:` Validation of `agents/*.md` MUST run independently of byte-parity checks so mutations to both renderer and output cannot bypass schema enforcement.
- `Invariant:` Bundled global plugin agents (`agents/*.md`) MUST NOT assume `.agents/skills/` exists in consumer workspaces; workspace files (`AGENTS.md`, `.agents/...`) are referenced only as conditional "(when present in workspace)".
- `Invariant:` `hooks/pre-tool-use.mjs` MUST emit `decision: "force_ask"` for any shell segment invoking `git ... push` or `git ... commit` (with arbitrary short or long git global options) and for `deploy:prod`, while returning `{}` for safe commands (`git status`, `git diff`, `npm test`) and non-`run_command` tools.

---

## 6. Consequences & Verification

- **Positive Outcomes:** Antigravity loads all 6 bundled agents cleanly; CI catches invalid frontmatter fields or missing skills immediately; standalone global plugin users experience zero broken `.agents/` references; `git commit` and flagged `git push` invocations cannot bypass the opt-in safety gate.
- **Accepted Trade-Offs:** The built-in YAML frontmatter parser targets flat keys, inline arrays, and simple block lists used by agent definitions rather than full YAML 1.2 anchors/multiline scalars. Complex shell constructs like command substitution (`$(git push)`) inside subshells are outside the minimal < 100 LOC hook budget and remain gated by Antigravity's native sandbox policy.
- **Rollback / Exit Strategy:** Revert `scripts/lib/antigravity-agents.mjs`, `scripts/lib/antigravity-plugin.mjs`, `hooks/pre-tool-use.mjs`, and re-run `syncAntigravityPlugin(process.cwd())`.
- **Verification Plan:** Mutation-verified regression tests in `tests/commands-plugin.test.mjs` proving validator rejection on `commandExecutionPolicy: none` and unknown skills, hook `force_ask` on flagged `git push`/`git commit` and `{}` on safe commands, and portable plugin-mode `Read First` assertions, plus `tests/tiers-adapters.test.mjs` verifying per-repo backwards compatibility.
