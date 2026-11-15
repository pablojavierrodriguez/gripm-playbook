---
description: Run static code-level UX and accessibility audit and propose targeted fixes (Standalone or Tracked mode).
argument-hint: "[--strict | --profile web-core|mobile-shell|editorial-hygiene|all | path]"
---

# /audit-ux - Static UX & Accessibility Audit

Target options: `$ARGUMENTS` (optional flags such as `--strict`, `--profile all`, `--profile mobile-shell`, or a target directory).

## Read First

- `.agents/skills/code-level-ux-auditor/SKILL.md`
- `.agents/skills/product-designer/SKILL.md`

## Execution Protocol

1. **Run the Static UX Auditor:**
   - Execute `npx -y @gripm/playbook audit --format json` (append `--strict` or `--profile ...` from `$ARGUMENTS` when requested; fallback `npx playbook audit` or `npm run audit:ux`).
2. **Inspect Findings by Severity:**
   - Group findings by `ERROR` (blocking tactile/a11y failure), `WARNING` (ergonomic/motion/typography degradation), and `INFO`.
   - Read the flagged `file:line` JSX/TSX context directly to confirm the pattern and understand surrounding layout/state constraints.
3. **Propose Minimal, Targeted Code Fixes:**
   - Fix root causes (for example: >= 44x44px hit targets, accessible labels, portaled overlays, semantic tokens, keyboard/decimal input handling, or replacing em-dash/en-dash copy with ` - `).
   - Never silence findings with `// ux-audit-ignore` unless a genuine false positive is verified and documented.

## Operating Modes

- **Standalone Mode (Default - no `backlog/tasks/` required):**
  - Audit the repository or changed files directly, present the structured findings report (`ruleId`, `severity`, `file:line`), and provide or apply the targeted code fixes in the working tree or PR review.
- **Tracked Mode (Opt-in when `backlog/tasks/` or `.gripm/` is present):**
  - Honor `"audit.profiles"` in `.gripm/config.json` alongside `.uxaudit.json`.
  - Map blocking `ERROR`/`WARNING` findings to the active `doing` or `review` task ACs (`npx -y @gripm/playbook gate <ID>` runs this audit automatically at Step 5), and offer to log deferred baseline debt in `backlog/tasks/` if approved by the PO.
