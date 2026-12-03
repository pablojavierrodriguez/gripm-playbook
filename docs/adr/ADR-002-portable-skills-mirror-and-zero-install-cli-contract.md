# ADR-002: Enforce Portable Skills Mirror Without Escaping Links and Standardize Zero-Install `npx -y @gripm/playbook` CLI Contract

- **Date:** `2026-12-02`
- **Status:** `Accepted`
- **Owners:** `Principal Engineer / PO`
- **Related Work:** `PLAY-103`, `PLAY-074`, `PLAY-082`

---

## 1. Context & Forces

`@gripm/playbook` distributes standalone skills and native plugin agents across three channels: `npx skills add pablojavierrodriguez/gripm-playbook` (reading root `skills/`), Antigravity Marketplace (`plugin.json`, `agents/*.md`, `skills/`), and Claude Code Plugin Marketplace (`.claude-plugin/plugin.json`, `.claude/commands/*.md`, `skills/`). Pre-release auditing of v3.0.0 surfaced two portability defects:

- **Current State:**
  1. Generated adapters (`scripts/lib/antigravity-agents.mjs`, `scripts/lib/harness-templates.mjs`, `scripts/lib/tier-templates.mjs`), `scripts/init.mjs`, `agents/*.md`, `.agents/` governance docs, `.agents/workflows/audit-ux.md`, `.claude/commands/audit-ux.md`, `skills/*/SKILL.md`, and `README.md` invoked bare `npx playbook <cmd>`. When `@gripm/playbook` is not installed in a consumer's local `node_modules`, npm resolves bare `npx playbook` to an unrelated package named `playbook` on the registry instead of `@gripm/playbook`.
  2. Root `skills/` is a byte-identical mirror of `.agents/skills/` (and `.agents/stacks/*/skills/`). Because 6 core skills contained 11 Markdown links escaping the skill directory (`../../TEAM_PLAYBOOK.md`, `../../STATE_MACHINE.md`, `../../rules/git-workflow.md`), those links resolved inside `.agents/skills/` but broke in `skills/`. `scripts/lib/doc-checks.mjs` previously skipped `skills/` inside `checkMarkdownLinks()`, hiding all 11 broken links from CI.
- **Constraints:**
  - Root `skills/` MUST remain 100% byte-identical to canonical `.agents/skills/` and `.agents/stacks/*/skills/` (`npm run plugin:sync -- --check`).
  - Internal skill-local links (`./references/*.md` or `references/*.md`) MUST remain clickable Markdown links in both `.agents/skills/` and `skills/`.
  - Zero external runtime dependencies; `scripts/lib/doc-checks.mjs` and `scripts/validate-repo.mjs` must stay under 500 LOC.
  - Zero Unicode em-dash or en-dash characters across all documentation and artifacts.

---

## 2. Decision Drivers

1. **Zero-Install Reliability:** Every CLI invocation embedded in skills, agents, workflows, adapters, and documentation must execute cleanly in any repository without prior `npm install @gripm/playbook`.
2. **True Mirror Portability:** `skills/` must be self-contained and free of broken relative links without sacrificing byte-for-byte parity with `.agents/skills/`.
3. **Mechanical Regression Prevention:** CI (`npm run validate`) must actively fail on both broken links inside `skills/` and bare `npx playbook ` regressions in plugin/standalone artifacts.
4. **Operational Simplicity:** Eliminate special-case validator exemptions rather than adding link-rewriting build steps.

---

## 3. Considered Options

| Option | Summary | Pros | Cons | Migration / Maintenance Cost |
| :--- | :--- | :--- | :--- | :--- |
| **Option A** | Keep `skills/` exempted in `checkMarkdownLinks()` and document `npx playbook` as local-only | Zero immediate edits | Leaves 11 broken links in published `skills/` and causes bare `npx playbook` to fetch the wrong npm package in standalone repos | Low upfront, high user failure rate |
| **Option B** | Replace escaping `../../...` Markdown links in `.agents/skills/*/SKILL.md` with inline code path references (preserving internal `references/*.md` links), standardize all CLI commands to `npx -y @gripm/playbook `, remove the `skills/` exemption in `checkMarkdownLinks()`, and enforce `checkZeroInstallCliContract()` in `validate-repo.mjs` | 100% byte parity preserved, zero broken links in `skills/`, zero-install commands work everywhere, mechanically enforced in CI | Cross-directory references in `SKILL.md` become inline code paths instead of clickable relative links | Low |
| **Option C** | Rewrite relative links dynamically during `plugin:sync` so `.agents/skills/` and `skills/` hold different link targets | Keeps clickable relative links inside `.agents/skills/` | Breaks byte-identical parity between `.agents/skills/` and `skills/`, complicates `sync-root-skills.mjs`, and still leaves broken links when installed standalone via `npx skills add` | Medium |

---

## 4. Decision

- **Chosen Option:** `Option B` - Portable inline code references for cross-directory governance files, standardized `npx -y @gripm/playbook ` invocations, and mechanical CI enforcement.
- **Module Boundaries & Public API:**
  - `.agents/skills/*/SKILL.md` (and mirrored `skills/*/SKILL.md`): Replace out-of-folder Markdown links (`../../TEAM_PLAYBOOK.md`, `../../STATE_MACHINE.md`, `../../rules/git-workflow.md`) with inline code references (`` `.agents/TEAM_PLAYBOOK.md` ``, `` `.agents/STATE_MACHINE.md` ``, `` `.agents/rules/git-workflow.md` ``). Preserve all skill-local `references/*.md` Markdown links untouched.
  - `scripts/lib/antigravity-agents.mjs`, `scripts/lib/harness-templates.mjs`, `scripts/lib/tier-templates.mjs`, `scripts/init.mjs`, `agents/*.md`, `.agents/STATE_MACHINE.md`, `.agents/TEAM_PLAYBOOK.md`, `.agents/workflows/*.md`, `.claude/commands/*.md`, `README.md`: Standardize all bare `npx playbook ` invocations to `npx -y @gripm/playbook `.
  - `scripts/lib/doc-checks.mjs`: Remove the `skills/` skip in `checkMarkdownLinks()` so every Markdown link in `skills/` is validated. Export `checkZeroInstallCliContract(root, onFail)` to fail on bare `npx playbook ` in `agents/*.md`, `skills/*/SKILL.md`, `.agents/skills/*/SKILL.md`, `.agents/workflows/*.md`, and `.claude/commands/*.md`.
  - `scripts/validate-repo.mjs`: Invoke `checkZeroInstallCliContract(ROOT, fail)` during repository validation.

---

## 5. Domain Invariants & Security Boundaries

- `Invariant:` Every relative Markdown link inside `skills/` MUST resolve to an existing file on disk; `checkMarkdownLinks()` MUST NOT exempt `skills/`.
- `Invariant:` Root `skills/` MUST maintain 100% byte-for-byte parity with canonical `.agents/skills/` and `.agents/stacks/*/skills/` (`npm run plugin:sync -- --check`).
- `Invariant:` Standalone and plugin artifacts (`agents/*.md`, `skills/*/SKILL.md`, `.agents/skills/*/SKILL.md`, `.agents/workflows/*.md`, `.claude/commands/*.md`) MUST NOT contain bare `npx playbook ` invocations, preventing unintended resolution of an unrelated npm registry package.
- `Invariant:` All internal skill references (`references/*.md`) MUST remain valid relative Markdown links inside both `.agents/skills/` and `skills/`.

---

## 6. Consequences & Verification

- **Positive Outcomes:** Zero broken links in `skills/`; standalone users running `npx skills add` or the global Antigravity/Claude plugins invoke the exact `@gripm/playbook` package every time; CI mechanically blocks link or CLI regressions.
- **Accepted Trade-Offs:** Governance file pointers inside `SKILL.md` files (such as `.agents/TEAM_PLAYBOOK.md`) are formatted as inline code rather than clickable relative Markdown links so they remain valid across both `.agents/skills/` and standalone `skills/` installations.
- **Rollback / Exit Strategy:** Revert edits to `scripts/lib/doc-checks.mjs`, `scripts/validate-repo.mjs`, templates, and `.agents/skills/*/SKILL.md`, then run `npm run plugin:sync`.
- **Verification Plan:** Mutation-verified regression tests in `tests/validate-repo.test.mjs`, `tests/root-skills.test.mjs`, and `tests/cli-router-zero-install.test.mjs` proving `checkMarkdownLinks()` rejects broken links in `skills/` and `checkZeroInstallCliContract()` rejects bare `npx playbook ` in `agents/` and `skills/`, plus `npm run plugin:sync -- --check`, `npm run validate`, and `node scripts/check-loc.mjs`.
