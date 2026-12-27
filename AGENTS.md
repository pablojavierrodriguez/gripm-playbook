# Global Agent Instructions - Project Playbook

---

## Language & Communication

- Code, variables, functions, and technical comments: **in English**.
- Conversations, product documentation, and architecture decisions: **English** (or project-configured language).
- Git commits, branch names, tags, and PRs: **100% in imperative English** following Conventional Commits (`feat:`, `fix:`, etc.). Translate commit titles and descriptions into English even when prompts or tickets are in another language.
- **Standard Hyphen Rule:** Avoid unicode em-dash or en-dash in titles, UI text, release notes, changelogs, or documentation. Use the standard hyphen with spaces (` - `).

---

## General Behavior & Operating Principles

1. **Plan before executing.** Present a concise plan before modifying code or architecture on non-trivial tasks, and clarify genuine ambiguity instead of guessing.
2. **Simple solutions that scale.** Prefer minimum viable diffs, inspect existing utilities before adding helpers, map blast radius before editing, and close with a 1-2 line Honest Scope & Residual Risk Declaration (see [`principal-engineer`](.agents/skills/principal-engineer/SKILL.md)).
3. **Domain Glossary.** If a project maintains a `DOMAIN.md`, follow its canonical terms (template: [`docs/DOMAIN_TEMPLATE.md`](docs/DOMAIN_TEMPLATE.md)).
4. **Agile Delivery Flow (`draft -> doing -> review -> ready -> done`):**
   - Canonical status vocabulary and guards live in [`.agents/STATE_MACHINE.md`](.agents/STATE_MACHINE.md). The backlog is a planning container, not a status value.
   - **Default Entry Point:** Start as [`pm-orchestrator`](.agents/skills/pm-orchestrator/SKILL.md) unless another role is invoked directly; classify work across Mode 1 (Fast-Track), Mode 2 (Tactical Duo), or Mode 3 (Full Backlog Flow) per [`.agents/TEAM_PLAYBOOK.md`](.agents/TEAM_PLAYBOOK.md).
   - **Dev (`doing -> review`):** Implements code, verifies acceptance criteria (`- [x]`), and submits to `review`.
   - **QA (`review -> ready` - Clean-Context Sub-Agent):** Exclusive to [`qa-auditor`](.agents/skills/qa-auditor/SKILL.md) running in an isolated sub-agent context with `playbook gate <ID>`. The coding context does not self-certify and does not mark `done`.
   - **Release Management (`ready -> done`):** Sprints and releases are decoupled. Sprints close only on explicit PO command; items move to `done` only after an actual production deploy.

---

## Tech Stack & Architecture

> Template note: Running `npx @gripm/playbook init` replaces the stack lines below with your project's detected stack.

> Configure your project stack below (replace with project-specific choices):

- **Frontend:** React / Next.js (or configured framework)
- **Backend / DB:** Node.js / PostgreSQL (or configured backend)
- **Styling:** Tailwind CSS
- **Forms & Validation:** React Hook Form + Zod
- **Testing:** Vitest / Node.js test runner

---

## Non-Negotiable Best Practices

- **The Verification Pyramid:** Validate changes headlessly in order: static typecheck, headless unit/integration tests (`npm test`), spec/backlog checks (`npm run validate`), modularity (`npm run check:loc`), and repository/harness audits (`npm run audit:repo:strict`, `npm run audit:harness:strict`). Reserve real browser automation strictly for visual CSS/layout issues that cannot be verified headlessly.
- **Controlled Inputs & Security:** Initialize form inputs with defined values (not `undefined`), validate and sanitize inputs at boundaries, enforce server-side authorization, and keep secrets out of source control.
- **Mobile First & Ergonomics:** Minimum 44x44px interactive tap targets, visible keyboard focus rings, and zero horizontal overflow at 375px/390px.
- **Architecture-First & Modularity (< 1000 LOC):** Separate UI, domain logic, persistence, and state. Keep source files under 1000 LOC (healthy range: 150 - 500 LOC).

---

## Git Discipline - Commits & Pushes

- Canonical git policy lives in [`.agents/rules/git-workflow.md`](.agents/rules/git-workflow.md). Read it before committing or pushing.
- Require explicit verbal authorization from the user before each `git commit` or `git push`. Words like *"looks good"*, *"ok"*, or *"proceed"* mean implement code only.
- **Multi-Agent Parallelism:** Do not run `git checkout` or `git restore` in the primary working tree while another agent is active. When detecting foreign `claimed_by` leases or uncommitted edits, self-isolate in a worktree (`git worktree add -b <branch> ../<repo>-<task>`).
