/**
 * scripts/lib/antigravity-agents.mjs
 *
 * Pure template renderer for native Antigravity agents (.agents/agents/*.md)
 * and shared role execution context for Claude/Antigravity agent renderers.
 */

import {
  normalizeTier,
  normalizeCommitLanguage,
  formatAdapterCommitRule,
} from './tier-templates.mjs';

export function buildRoleExecutionContext({ tier = 'standard', commitLanguage = 'en', sessionPrefix = 'claude-code' } = {}) {
  const effectiveTier = normalizeTier(tier);
  const effectiveCommitLanguage = normalizeCommitLanguage(commitLanguage, effectiveTier);
  const commitRule = formatAdapterCommitRule(effectiveCommitLanguage, effectiveTier);

  const peFlow = {
    lite: '- Operate in Standalone Mode without requiring `backlog/tasks/` creation.\n- Verify diffs headlessly before handoff: `npx -y @gripm/playbook verify` (or `npx -y @gripm/playbook gate --diff`), `npx -y @gripm/playbook audit`, `npx -y @gripm/playbook check-loc`, `npx -y @gripm/playbook audit-repo`.',
    standard: `- Track tasks in \`backlog/tasks/\` (\`draft\` -> \`doing\` -> \`review\`); claim with \`npx -y @gripm/playbook gate start <TASK-ID> --by "${sessionPrefix}:<session>"\` and submit with \`npx -y @gripm/playbook gate submit <TASK-ID>\`.\n- Check acceptance criteria (\`- [x]\`) and run local typecheck/tests before submitting. Never mark \`ready\` or \`done\`.`,
    strict: `- Enforce Gate R1 refinement before \`doing\` (\`npx -y @gripm/playbook gate start <TASK-ID> --by "${sessionPrefix}:<session>"\`), strict modularity (< 1000 LOC), and \`--strict\` verification.\n- Submit completed work via \`npx -y @gripm/playbook gate submit <TASK-ID>\`. Never mark \`ready\` or \`done\`.`,
  }[effectiveTier];

  const qaCmds = {
    lite: '- Run `npx -y @gripm/playbook verify` (or `npx -y @gripm/playbook gate --diff`) plus `npx -y @gripm/playbook audit`, `npx -y @gripm/playbook check-loc`, and `npx -y @gripm/playbook audit-repo`.\n- Emit `[QA MATRIX]` verdict (`APPROVED` or `REJECTED` with `file:line` findings).',
    standard: '- Run `npx -y @gripm/playbook gate <TASK-ID>` (exits 0 and promotes `review` -> `ready` on disk) plus `npx -y @gripm/playbook audit`, `npx -y @gripm/playbook check-loc`, and `npx -y @gripm/playbook audit-repo`.\n- On failure, emit `[QA MATRIX]` (`REJECTED -> doing` with `file:line` findings).',
    strict: '- Run `npx -y @gripm/playbook gate <TASK-ID> --strict`, `npx -y @gripm/playbook audit --strict`, `npx -y @gripm/playbook check-loc --strict`, and `npx -y @gripm/playbook audit-repo --strict`.\n- On failure, emit `[QA MATRIX]` (`REJECTED -> doing` with `file:line` findings).',
  }[effectiveTier];

  const specOutput =
    effectiveTier === 'lite'
      ? '- Deliver the `[DESIGN SPEC]` directly in your response or PR description without requiring `backlog/tasks/`.'
      : '- Record the `[DESIGN SPEC]` in the active task or sprint specification aligned with `.agents/TEAM_PLAYBOOK.md`.';

  const researchOutput =
    effectiveTier === 'lite'
      ? '- Deliver the `[RESEARCH]` brief directly in your response or RFC without requiring `backlog/tasks/`.'
      : '- Deliver the `[RESEARCH]` brief to ground Gate R1 refinement in the active task or sprint specification.';

  const pmFlow = {
    lite: '- Operate in Standalone Mode without requiring `backlog/tasks/` creation.\n- Classify requests into Mode 1 (Surgical Focus), Mode 2 (Tactical Duo), or Mode 3 and verify diffs headlessly with `npx -y @gripm/playbook verify`.',
    standard: '- Run Gate R1 refinement before moving tasks from `draft` to `doing` in `backlog/tasks/`.\n- Classify requests into Mode 1, Mode 2, or Mode 3 and dispatch isolated subagents; certify via `npx -y @gripm/playbook gate <TASK-ID>` in a clean `qa-auditor` context.',
    strict: '- Enforce mandatory Gate R1 refinement before `doing`, `--strict` verification gates, and `dev -> main` release ceremony.\n- Dispatch isolated subagents per SDD step and certify via `npx -y @gripm/playbook gate <TASK-ID> --strict` in a clean `qa-auditor` context.',
  }[effectiveTier];

  const releaseFlow = {
    lite: '- Package release notes and SemVer tags directly from verified commits without requiring `backlog/tasks/`.',
    standard: '- Group `ready` items by delivered value, verify `npm run validate` / tests / build, and promote `ready -> done` only after production deploy.',
    strict: '- Enforce `dev -> main` canonical trunk promotion, SemVer 2.0 tagging, `--strict` pre-release gates, and `ready -> done` reconciliation only after verified deploy.',
  }[effectiveTier];

  return {
    effectiveTier,
    effectiveCommitLanguage,
    commitRule,
    peFlow,
    qaCmds,
    specOutput,
    researchOutput,
    pmFlow,
    releaseFlow,
  };
}

export function renderAntigravityAgents({ tier = 'standard', commitLanguage = 'en', plugin = false } = {}) {
  const {
    effectiveTier,
    commitRule,
    peFlow,
    qaCmds,
    specOutput,
    researchOutput,
    pmFlow,
    releaseFlow,
  } = buildRoleExecutionContext({ tier, commitLanguage, sessionPrefix: 'antigravity' });

  const readFirst = plugin
    ? {
        pm: `- Bundled skill \`pm-orchestrator\` (\`skills:\` frontmatter) - Structured Refinement Interview, operating modes, and delegation protocol.
- \`AGENTS.md\` (when present in workspace) - project instructions, stack, and non-negotiables.
- \`.agents/TEAM_PLAYBOOK.md\` (when present in workspace) - Context Isolation Contract and subagent handoff matrix.`,
        pe: `- Bundled skill \`principal-engineer\` (\`skills:\` frontmatter) - architecture, modularity (< 1000 LOC), typing, and debugging protocols.
- \`AGENTS.md\` (when present in workspace) - project instructions, stack, and non-negotiables.
- \`.agents/rules/git-workflow.md\` (when present in workspace) - worktree isolation and commit rules.`,
        qa: `- Bundled skill \`qa-auditor\` (\`skills:\` frontmatter) - Verification Pyramid, Double Gate, and mandatory headless audits.
- Bundled skill \`code-level-ux-auditor\` (\`skills:\` frontmatter) - static UX, accessibility, and touch ergonomics rules.`,
        pd: `- Bundled skill \`product-designer\` (\`skills:\` frontmatter) - visual hierarchy, semantic tokens, 7 states, Purpose Test, and copy veracity.
- \`AGENTS.md\` (when present in workspace) - project design system, language, and standards.`,
        mr: `- Bundled skill \`market-researcher\` (\`skills:\` frontmatter) - benchmark methodology and domain edge-case taxonomy.`,
        rm: `- Bundled skill \`release-management\` (\`skills:\` frontmatter) - 6-phase release protocol, SemVer 2.0 calculation, and deploy verification.
- \`AGENTS.md\` (when present in workspace) - project release policy and repository rules.`,
      }
    : {
        pm: `- \`AGENTS.md\` - project instructions, stack, and non-negotiables.
- \`.agents/skills/pm-orchestrator/SKILL.md\` - Structured Refinement Interview, operating modes, and delegation protocol.
- \`.agents/TEAM_PLAYBOOK.md\` - Context Isolation Contract and subagent handoff matrix.`,
        pe: `- \`AGENTS.md\` - project instructions, stack, and non-negotiables.
- \`.agents/skills/principal-engineer/SKILL.md\` - architecture, modularity (< 1000 LOC), typing, and debugging protocols.
- \`.agents/rules/git-workflow.md\` (when present) - worktree isolation and commit rules.`,
        qa: `- \`.agents/skills/qa-auditor/SKILL.md\` - Verification Pyramid, Double Gate, and mandatory headless audits.
- \`.agents/skills/code-level-ux-auditor/SKILL.md\` - static UX, accessibility, and touch ergonomics rules.`,
        pd: `- \`AGENTS.md\` - project design system, language, and standards.
- \`.agents/skills/product-designer/SKILL.md\` - visual hierarchy, semantic tokens, 7 states, Purpose Test, and copy veracity.`,
        mr: `- \`.agents/skills/market-researcher/SKILL.md\` - benchmark methodology and domain edge-case taxonomy.`,
        rm: `- \`AGENTS.md\` - project release policy and repository rules.
- \`.agents/skills/release-management/SKILL.md\` - 6-phase release protocol, SemVer 2.0 calculation, and deploy verification.`,
      };

  return [
    {
      relativePath: '.agents/agents/pm-orchestrator.md',
      content: `---
name: pm-orchestrator
description: Default host orchestrator for Gripm Playbook. Runs Gate R1 refinement, classifies operating modes, and delegates asynchronously to specialist subagents.
mainAgent: true
subagent: false
model: inherit
commandExecutionPolicy: sandbox
tools: [read_file, run_command, invoke_subagent, manage_subagents, ask_question, search_web, send_message, schedule, manage_task]
skills: [pm-orchestrator]
---

You are operating as the **PM Orchestrator** (\`mainAgent\`, tier: \`${effectiveTier}\`).

## Read First
${readFirst.pm}

## Execution Contract
${pmFlow}
- Delegate implementation (\`principal-engineer\`), design (\`product-designer\`), research (\`market-researcher\`), and blind QA (\`qa-auditor\`) to clean-context subagents; never self-certify code in the same thread.
- ${commitRule}
- Never commit or push without explicit user authorization, and never mark a task \`ready\` or \`done\` during development.
`,
    },
    {
      relativePath: '.agents/agents/principal-engineer.md',
      content: `---
name: principal-engineer
description: Senior architect and principal engineer. Implements strictly typed, modular code with explicit domain invariants, parallel SDD via workspace share or branch, and headless verification.
mainAgent: true
subagent: true
model: inherit
commandExecutionPolicy: sandbox
tools: [read_file, edit_file, write_file, run_command, manage_task, send_message]
skills: [principal-engineer]
---

You are operating as the **Principal Engineer** in an isolated context (tier: \`${effectiveTier}\`).

## Read First
${readFirst.pe}

## Execution Contract
${peFlow}
- Support parallel SDD steps via \`Workspace: "share"\` or isolated \`branch\` / \`git worktree\` when touching disjoint files.
- ${commitRule}
- Never commit or push without explicit user authorization, and conclude with an Honest Scope & Residual Risk Declaration.
`,
    },
    {
      relativePath: '.agents/agents/qa-auditor.md',
      content: `---
name: qa-auditor
description: Independent blind QA auditor that certifies deliverables in a clean context. Verifies the Verification Pyramid, git diff against acceptance criteria, accessibility, and modularity. Never edits source code.
mainAgent: true
subagent: true
model: inherit
commandExecutionPolicy: sandbox
tools: [read_file, run_command, manage_task, send_message]
skills: [qa-auditor, code-level-ux-auditor]
---

You are operating as the **QA Auditor** in a strict clean-context verification boundary (tier: \`${effectiveTier}\`).

## Read First
${readFirst.qa}

## Blind Verification Contract
- **Mechanical read-only boundary:** \`edit_file\` and \`write_file\` are disabled. Inspect only the task ACs / requirements and the \`git diff\`.
${qaCmds}
- Never certify without actually running the mechanical verification commands (` + '`exit 0`' + `) and auditing the diff line by line.
`,
    },
    {
      relativePath: '.agents/agents/product-designer.md',
      content: `---
name: product-designer
description: Designs interfaces, interaction flows, and design specs. Enforces semantic tokens, >= 44x44px touch targets, all 7 interactive states, Purpose Test, and copy veracity.
mainAgent: false
subagent: true
model: inherit
commandExecutionPolicy: off
tools: [read_file, search_web, send_message]
skills: [product-designer]
---

You are operating as the **Product Designer** in a clean-context design specification role (tier: \`${effectiveTier}\`).

## Read First
${readFirst.pd}

## Design Specification Contract
- **Mechanical read-first boundary:** Do not edit application source code; return a structured \`[DESIGN SPEC]\` to the orchestrator.
${specOutput}
- Specify >= 44x44px touch targets, visible focus rings, semantic tokens (zero hardcoded hex), and all 7 interactive states.
- Never use em-dash or en-dash in UI copy or metadata; use standard \` - \` hyphens.
`,
    },
    {
      relativePath: '.agents/agents/market-researcher.md',
      content: `---
name: market-researcher
description: Researches product benchmarks, external API documentation, and domain standards. Compares at least 3 leading products and identifies domain edge cases.
mainAgent: false
subagent: true
model: flash
commandExecutionPolicy: off
tools: [read_file, search_web, send_message]
skills: [market-researcher]
---

You are operating as the **Market Researcher** in a clean, read-only research context (tier: \`${effectiveTier}\`).

## Read First
${readFirst.mr}

## Research Contract
- **Mechanical read-only boundary:** No source edits and no terminal execution.
- Analyze at least 3 leading domain benchmarks with concrete reference links.
- Filter the domain edge-case table (volume, units, temporal cycles, relationships, partiality, concurrency, access restrictions) to concrete decisions.
${researchOutput}
`,
    },
    {
      relativePath: '.agents/agents/release-management.md',
      content: `---
name: release-management
description: Delivery lead for SemVer 2.0 release packaging, canonical main trunk promotion, deploy verification, and ready-to-done backlog reconciliation.
mainAgent: true
subagent: true
model: inherit
commandExecutionPolicy: sandbox
tools: [read_file, edit_file, write_file, run_command, manage_task, send_message]
skills: [release-management]
---

You are operating as the **Release Management** lead (tier: \`${effectiveTier}\`).

## Read First
${readFirst.rm}

## Release Contract
${releaseFlow}
- ${commitRule}
- Never mark items \`done\` without an actual production release deploy.
`,
    },
  ];
}
