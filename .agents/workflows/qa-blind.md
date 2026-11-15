---
description: Dispatch an isolated clean-context qa-auditor on the current git diff and run the Verification Pyramid (Standalone or Tracked mode).
argument-hint: "[TASK-ID | --base <ref> | --strict]"
---

# /qa-blind - Blind Clean-Context QA Certification

Target scope: `$ARGUMENTS` (a `TASK-ID` in Tracked Mode, or optional `--base <ref>` / `--strict` flags in Standalone Mode).

## Read First

- `.agents/skills/qa-auditor/SKILL.md`
- `.agents/skills/code-level-ux-auditor/SKILL.md`
- `.agents/TEAM_PLAYBOOK.md` (Context Isolation Contract & Per-Harness Mapping Table)

## Non-Negotiable Isolation Rules

1. **Clean Context Boundary:** Never certify code in the same thread or context window that wrote it. Always dispatch `qa-auditor` in a fresh isolated sub-agent or clean session using the active harness mechanism:
   - **Claude Code:** native `Agent` / `Task` sub-agent defined in `.claude/agents/qa-auditor.md`
   - **Antigravity:** `invoke_subagent` with clean verification prompt
   - **Cursor / OpenCode / Copilot / Windsurf / Fallback:** isolated session / clean CLI chat per `.agents/TEAM_PLAYBOOK.md`
2. **Read-Only Code Authority:** The `qa-auditor` MUST NOT edit application source code.
3. **Blind Payload Only:** Pass ONLY the requirements / Acceptance Criteria, `git diff` (or commit range), and verification commands. Never pass coder excuses or implementation rationale.

## Execution Protocol

Inside the clean-context `qa-auditor`:

1. **Execute Verification Pyramid (strict order):**
   - Strict typecheck / repo consistency -> headless unit & integration tests -> spec/backlog consistency -> file budget (`check-loc`) -> static UX audit (`audit`) -> production build.
2. **Audit `git diff` Line by Line:**
   - Confirm every AC / requirement is genuinely implemented in the diff.
   - Reject silent test evasions (`vi.mock()`/`jest.mock()` hiding real integrations), type escapes (`as unknown as`), or unaddressed >= 1000 LOC God-files.
   - Reserve browser checks strictly for visual CSS/layout issues not statically deducible.

## Operating Modes

- **Standalone Mode (Default - no `backlog/tasks/` required):**
  - Run `npx -y @gripm/playbook verify` (or `npx -y @gripm/playbook gate --diff --strict` / `--base <ref>`).
  - Emit `[QA MATRIX]` with mechanical command exit codes, blind diff audit, and final verdict (`APPROVED` or `REJECTED` with `file:line` findings).
- **Tracked Mode (Opt-in when `backlog/tasks/` or `.gripm/` is present):**
  - Verify the target task is in `status: review` with all ACs checked (`- [x]`).
  - Run `npx -y @gripm/playbook gate <TASK-ID> --by "<harness>:qa-<session>"` (never `--no-run` for certification).
  - On `exit 0` + blind diff pass, the gate promotes `review -> ready`. On failure, emit `REJECTED -> doing` with actionable `file:line` findings. Never mark `done`.
