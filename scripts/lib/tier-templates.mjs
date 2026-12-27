/**
 * scripts/lib/tier-templates.mjs
 *
 * Pure governance tier template renderers for AGENTS.md and harness adapters.
 * Supports three progressive adoption tiers:
 *   - lite:     Standalone skills + headless verification, zero mandatory backlog/tasks/ paperwork
 *   - standard: Pragmatic tracked workflow (backlog/tasks/ + gate-qa), configurable commit language
 *   - strict:   Full enterprise governance (--strict gates, worktree lease, dev -> main release, English commits)
 */

export const VALID_TIERS = ['lite', 'standard', 'strict'];
export const VALID_COMMIT_LANGUAGES = ['en', 'es', 'bilingual', 'any'];

export function normalizeTier(tier, fallback = 'standard') {
  if (typeof tier !== 'string') return fallback;
  const normalized = tier.trim().toLowerCase();
  return VALID_TIERS.includes(normalized) ? normalized : fallback;
}

export function normalizeCommitLanguage(commitLanguage, tier = 'standard', fallback = 'en') {
  if (normalizeTier(tier) === 'strict') return 'en';
  if (typeof commitLanguage !== 'string') return fallback;
  const normalized = commitLanguage.trim().toLowerCase();
  return VALID_COMMIT_LANGUAGES.includes(normalized) ? normalized : fallback;
}

export function formatCommitLanguageRule(commitLanguage, tier = 'standard') {
  const effectiveTier = normalizeTier(tier);
  const effectiveLang = normalizeCommitLanguage(commitLanguage, effectiveTier);

  if (effectiveTier === 'strict' || effectiveLang === 'en') {
    return '**100% in imperative English** following Conventional Commits (`feat:`, `fix:`, etc.). Even if a ticket or prompt is in Spanish, translate the commit title and description to English before committing.';
  }
  if (effectiveLang === 'es') {
    return 'Conventional Commits syntax (`feat:`, `fix:`, etc.) with **Spanish or English** descriptions allowed (`commitLanguage: es`).';
  }
  return `Conventional Commits syntax (\`feat:\`, \`fix:\`, etc.) with **English or Spanish** descriptions allowed (\`commitLanguage: ${effectiveLang}\`).`;
}

export function formatAdapterCommitRule(commitLanguage, tier = 'standard') {
  const effectiveTier = normalizeTier(tier);
  const effectiveLang = normalizeCommitLanguage(commitLanguage, effectiveTier);

  if (effectiveTier === 'strict' || effectiveLang === 'en') {
    return 'Commits, branches, and PRs must be 100% in imperative English (Conventional Commits), translating from Spanish tickets if necessary.';
  }
  if (effectiveLang === 'es') {
    return 'Commits follow Conventional Commits syntax (`feat:`, `fix:`, etc.); Spanish or English descriptions are allowed (`commitLanguage: es`).';
  }
  return `Commits follow Conventional Commits syntax (\`feat:\`, \`fix:\`, etc.); both English and Spanish descriptions are allowed (\`commitLanguage: ${effectiveLang}\`).`;
}

export function getTierNonNegotiables(tier = 'standard') {
  const effectiveTier = normalizeTier(tier);

  if (effectiveTier === 'lite') {
    return [
      '**No commit and no push without explicit verbal authorization.** "Looks good", "ok" and "proceed" mean implement code only.',
      '**Governance Tier `lite` (Standalone):** Zero mandatory `backlog/tasks/` creation, sprint ceremonies, or 8-question refinement interviews for code changes.',
      '**Run headless verification before completion:** `audit-ux`, `check-loc` (advisory < 1000 LOC), `audit-repo`, project tests/build, and blind diff QA via `playbook verify` / `gate-qa --diff`.',
      '**No browser sub-agent for logic, state, API or persistence.** Those are audited headlessly in milliseconds.',
    ]
      .map((item, index) => `${index + 1}. ${item}`)
      .join('\n');
  }

  if (effectiveTier === 'strict') {
    return [
      '**No commit and no push without explicit verbal authorization.** "Looks good", "ok" and "proceed" mean implement code only.',
      '**Every change maps to a task in `backlog/tasks/` (Strict):** Complete Gate R1 refinement before `doing`; dev moves `draft` to `doing` to `review`; only an isolated clean-context QA sub-agent moves `review` to `ready` via `gate-qa <ID>` or `playbook gate <ID>` (exit code 0).',
      '**Never mark `done` during development.** `done` is reserved for a real release deploy following the `dev -> main` ceremony.',
      '**Run the strict Verification Pyramid before any promotion:** `audit:ux:strict`, `check:loc:strict`, `audit:repo:strict`, headless tests, spec and backlog consistency, build.',
      '**No browser sub-agent for logic, state, API or persistence.** Those are audited headlessly in milliseconds.',
    ]
      .map((item, index) => `${index + 1}. ${item}`)
      .join('\n');
  }

  return [
    '**No commit and no push without explicit verbal authorization.** "Looks good", "ok" and "proceed" mean implement code only.',
    '**Pragmatic task flow (`backlog/tasks/`):** Track features in `backlog/tasks/` (`draft` -> `doing` -> `review` -> `ready`); use clean-context QA certification via `gate-qa <ID>` or `playbook gate <ID>` (or `gate-review` / Mode 1 Fast-Track for minor fixes).',
    '**Never mark `done` during development.** `done` is reserved for a real release deploy.',
    '**Run the Verification Pyramid before any promotion:** repo consistency, headless tests, spec and backlog consistency, static UX audit, build.',
    '**No browser sub-agent for logic, state, API or persistence.** Those are audited headlessly in milliseconds.',
  ]
    .map((item, index) => `${index + 1}. ${item}`)
    .join('\n');
}

export function getTierGitRules(tier = 'standard', commitLanguage = 'en') {
  const effectiveTier = normalizeTier(tier);
  const commitRule = formatAdapterCommitRule(commitLanguage, effectiveTier);

  if (effectiveTier === 'lite') {
    return [
      'Never commit or push without explicit verbal authorization for **each** action.',
      commitRule,
      'No mandatory `dev -> main` release ceremony or task-file bundling required.',
      'Never run `git checkout` or `git restore` in the primary working tree while another agent works here.',
      'Foreign uncommitted changes in `git status --porcelain` (files `A ` or `M ` not created by the active session) mandate immediate worktree isolation: do not struggle with the dirty index or revert foreign work, isolate via worktree instead.',
    ]
      .map((item) => `- ${item}`)
      .join('\n');
  }

  if (effectiveTier === 'strict') {
    return [
      'Never commit or push without explicit verbal authorization for **each** action.',
      commitRule,
      'One task, one consolidated commit: the code and the task file.',
      'Never run `git checkout` or `git restore` in the primary working tree while another agent works here.',
      'A `doing` item carrying a foreign `claimed_by` owns the tree: never revert or clean it.',
      'Foreign uncommitted changes in `git status --porcelain` (files `A ` or `M ` not created by the active session) mandate immediate worktree isolation: do not struggle with the dirty index or revert foreign work, isolate via worktree instead.',
      'Parallel work runs in isolated worktrees: `git worktree add -b <branch> ../<repo>-<task>`.',
      'Mandatory `dev -> main` release ceremony: never trigger production deploys from `dev`.',
    ]
      .map((item) => `- ${item}`)
      .join('\n');
  }

  return [
    'Never commit or push without explicit verbal authorization for **each** action.',
    commitRule,
    'When working on a tracked task, consolidate code changes and the task file cleanly.',
    'Never run `git checkout` or `git restore` in the primary working tree while another agent works here.',
    'A `doing` item carrying a foreign `claimed_by` owns the tree: never revert or clean it.',
    'Foreign uncommitted changes in `git status --porcelain` (files `A ` or `M ` not created by the active session) mandate immediate worktree isolation: do not struggle with the dirty index or revert foreign work, isolate via worktree instead.',
    'Parallel work runs in isolated worktrees: `git worktree add -b <branch> ../<repo>-<task>`.',
  ]
    .map((item) => `- ${item}`)
    .join('\n');
}

export function renderLiteAgentsMd({
  projectName = 'Project',
  language = 'en',
  techStack = {},
  commitLanguage = null,
  roles = null,
  stacks = null,
} = {}) {
  const langLabel = language === 'es' ? 'Spanish' : 'English';
  const effectiveCommitLang = normalizeCommitLanguage(commitLanguage ?? language, 'lite');
  const commitRule = formatCommitLanguageRule(effectiveCommitLang, 'lite');
  const stackContextProvided = Array.isArray(stacks) || (techStack && typeof techStack === 'object');
  const hasUiStack = !stackContextProvided ||
    (Array.isArray(stacks) && stacks.some((s) => ['react', 'nextjs', 'mobile', 'pwa'].includes(s))) ||
    /react|next|vue|svelte|angular|tailwind/i.test(String(techStack?.Frontend || ''));

  const stackLines = ['Frontend', 'Backend / DB', 'Styling', 'Forms & Validation', 'Testing']
    .map((cat) => `- **${cat}:** ${techStack?.[cat] ?? 'Not detected in package.json'}`);

  const lines = [
    `# Global Agent Instructions - ${projectName}`,
    '',
    `- **Language:** Code in English; docs & chat in **${langLabel}**. Use standard \` - \` hyphens.`,
    `- **Commits:** ${commitRule}`,
    '',
    '## Tech Stack',
    '',
    ...stackLines,
    '',
    '## Operating Principles (Governance Tier: lite)',
    '',
    '1. **Zero Mandatory Backlog Paperwork:** Standalone mode - do not require backlog task files or sprint ceremonies.',
    '2. **Minimum Viable Diff:** Clarify genuine ambiguity, map blast radius before editing, reuse repo utilities, and close with a 1-2 line Honest Scope & Residual Risk Declaration.',
    '3. **Domain Glossary:** If `DOMAIN.md` exists in the repo, follow its canonical business terms.',
  ];

  if (roles !== false) {
    lines.push('4. **Opt-in Role Skills:** Use installed role skills directly on the repo and git diff without mandatory state-machine ceremony.');
  }

  lines.push(
    '',
    '## Verification & Guardrails',
    '',
    '- **Headless Gates:** Run project typecheck/tests plus `npx -y @gripm/playbook verify`, `audit` (`audit-ux`), `check-loc`, `audit-repo`, and `audit-harness`.',
    '- **Deterministic Hooks:** Run `npx -y @gripm/playbook hooks install` for zero-token Git/Claude verification.',
    '- **Security & Modularity:** Validate inputs at boundaries, keep secrets out of git, and keep source files under 1000 LOC (healthy range: 150 - 500 LOC).',
  );

  if (hasUiStack) {
    lines.push('- **UI & Ergonomics:** Keep Controlled Inputs initialized (not `undefined`), 44x44px touch targets, visible focus rings, and zero horizontal overflow at 375px.');
  }

  lines.push(
    '- **Optional Modules:** Opt in anytime with `npx @gripm/playbook init --board`, `--roles`, `--sprints`, or `--ci`.',
    '',
    '## Git Discipline',
    '',
    '- Require explicit verbal user authorization before each `git commit` or `git push`. Words like "ok" or "proceed" mean implement code only.',
    '- Check `git status` before editing; do not revert or discard foreign uncommitted work in a shared tree.',
  );

  return `${lines.join('\n')}\n`;
}

export function renderTierOperatingSection({ tier = 'standard', roles = null } = {}) {
  const effectiveTier = normalizeTier(tier);

  if (effectiveTier === 'lite') {
    const rolesBlock = roles === false
      ? ''
      : `\n4. **Standalone Role Skills (\`.agents/skills/\`):** When opted in (\`--roles\`), skills operate directly on the repository and git diff without requiring \`STATE_MACHINE.md\` transitions:\n   - \`principal-engineer\`: typed, modular architecture and implementation.\n   - \`product-designer\` & \`code-level-ux-auditor\`: UI/UX design and static accessibility/ergonomics checks.\n   - \`qa-auditor\`: blind diff verification in a clean context when validating non-trivial changes.`;
    const nextNum = roles === false ? 4 : 5;
    return `## General Behavior & Operating Principles (Governance Tier: lite)

1. **Zero Mandatory Backlog Paperwork:** This repository uses Playbook **\`lite\` (Standalone) tier**. Do **not** require creating files in \`backlog/tasks/\`, sprint specs, or 8-question refinement interviews before implementing or reviewing changes.
2. **Plan & Clarify Proportionally:** Outline a brief plan for non-trivial changes and ask when requirements are genuinely ambiguous.
3. **Simple Solutions That Scale:** Prefer minimum viable diffs, inspect existing utilities before creating helpers, and map blast radius before editing. Conclude with a brief Honest Scope & Residual Risk Declaration.${rolesBlock}
${nextNum}. **Headless Verification Commands:**
   - \`npx -y @gripm/playbook verify\` (or \`npx -y @gripm/playbook gate --diff\`): taskless diff anti-slop and Verification Pyramid check without needing a \`TASK-ID\`.
   - \`npx -y @gripm/playbook audit\` (\`audit-ux\`): static UX & accessibility audit.
   - \`npx -y @gripm/playbook check-loc\` (\`check-loc\`): advisory file line budget (< 1000 LOC) with \`--ratchet\` support.
   - \`npx -y @gripm/playbook audit-repo\` (\`audit-repo\`): codebase health score, suppressions, spec drift, and debt scan.
${nextNum + 1}. **Optional Modules:** Opt in anytime with \`npx @gripm/playbook init --board\`, \`--roles\`, \`--sprints\`, or \`--ci\`.`;
  }

  if (effectiveTier === 'strict') {
    return `## General Behavior & Operating Principles (Governance Tier: strict)

1. **Plan before executing.** Present a clear plan before modifying code or architecture on any non-trivial task and wait for confirmation.
2. **Gate R1 Refinement by Inquiry, Not by Assumption.** Every item enters \`doing\` only after resolving edge cases, fallbacks, empty states, trade-offs, and negative scope in \`backlog/tasks/\` ([\`pm-orchestrator\`](.agents/skills/pm-orchestrator/SKILL.md)).
3. **Simple solutions that scale.** Minimum viable diff, map blast radius before editing, and close every intervention with an Honest Scope & Residual Risk Declaration.
4. **Mandatory Agile Delivery Flow (\`draft\` -> \`doing\` -> \`review\` -> \`ready\` -> \`done\`):**
   - **Canonical State Vocabulary:** Defined in [\`.agents/STATE_MACHINE.md\`](.agents/STATE_MACHINE.md). Every code change maps to a task in \`backlog/tasks/\`.
   - **Dev (\`doing\` -> \`review\`):** Implements code, checks acceptance criteria (\`- [x]\`), and submits via \`playbook gate submit <ID>\`.
   - **QA (\`review\` -> \`ready\` - Mandatory Clean-Context Sub-Agent):** Exclusive to [\`qa-auditor\`](.agents/skills/qa-auditor/SKILL.md) running in an isolated sub-agent context with \`playbook gate <ID>\` (or \`gate-qa <ID>\`). The author context never self-certifies and never marks \`done\`.
   - **Release Management (\`ready\` -> \`done\`):** Mandatory \`dev -> main\` release ceremony via [\`release-management\`](.agents/skills/release-management/SKILL.md). Marking \`done\` without an actual production deploy is prohibited.
5. **Decoupled Sprints & Releases:** Sprints are fixed timeboxes under PO sovereignty; releases assemble \`ready\` items by delivered value.
6. **Dynamic Operating Modes & Isolation:** Classify work across Mode 1 (Fast-Track), Mode 2 (Tactical Duo), and Mode 3 (Full Sprint Flow) per [\`.agents/TEAM_PLAYBOOK.md\`](.agents/TEAM_PLAYBOOK.md), keeping domain invariants sequential and verification isolated.`;
  }

  return `## General Behavior & Operating Principles (Governance Tier: standard)

1. **Plan before executing.** Present a clear plan before modifying code or architecture on non-trivial tasks and clarify ambiguities before coding.
2. **Simple solutions that scale.** Prefer minimum viable diffs, reuse repository utilities, map blast radius before editing, and include an Honest Scope & Residual Risk Declaration.
3. **Pragmatic Agile Delivery Flow (\`draft\` -> \`doing\` -> \`review\` -> \`ready\` -> \`done\`):**
   - Track feature and fix work in \`backlog/tasks/\` using [\`.agents/STATE_MACHINE.md\`](.agents/STATE_MACHINE.md) statuses.
   - **Mode 1 (Fast-Track):** Small bugfixes and targeted tweaks run directly via [\`principal-engineer\`](.agents/skills/principal-engineer/SKILL.md) without sprint ceremony.
   - **Mode 2 / Mode 3:** Component redesigns and features orchestrate [\`product-designer\`](.agents/skills/product-designer/SKILL.md), [\`principal-engineer\`](.agents/skills/principal-engineer/SKILL.md), and isolated clean-context QA certification via [\`qa-auditor\`](.agents/skills/qa-auditor/SKILL.md) and \`playbook gate <ID>\` (or \`gate-qa <ID>\`).
   - **Release Delivery:** Never mark \`done\` during development; \`done\` reflects released/deployed items.
4. **Decoupled Sprints & Releases:** Releases bundle \`ready\` items by delivered value; sprints never close automatically without explicit PO command.`;
}

export function renderTierBestPracticesSection({ tier = 'standard', stacks = null, techStack = null } = {}) {
  const effectiveTier = normalizeTier(tier);
  const stackContextProvided = Array.isArray(stacks) || (techStack && typeof techStack === 'object');
  const hasUiStack = !stackContextProvided ||
    (Array.isArray(stacks) && stacks.some((s) => ['react', 'nextjs', 'mobile', 'pwa'].includes(s))) ||
    /react|next|vue|svelte|angular|tailwind/i.test(String(techStack?.Frontend || ''));

  if (effectiveTier === 'lite') {
    const uiBullets = hasUiStack
      ? `\n- **Controlled Inputs:** Every form input has a defined initial value (never \`undefined\`).\n- **Mobile First & Ergonomics:** Minimum interactive tap target of **44x44px**, visible focus rings, and no horizontal overflow at 375px/390px.`
      : '';
    return `## Non-Negotiable Best Practices

- **Headless Verification Pyramid:**
  Validate code changes headlessly before wrapping up:
  1. Typecheck (e.g. \`tsc --noEmit\`, 0 errors if TypeScript is used).
  2. Headless unit & integration tests (e.g. \`npm test\`).
  3. Static checks: \`npx -y @gripm/playbook verify\`, \`npx -y @gripm/playbook check-loc\`, and \`npx -y @gripm/playbook audit-repo\`.
  4. Production build (e.g. \`npm run build\` when present).
- **Security First:** Validate and sanitize inputs at boundaries and never commit secrets.${uiBullets}
- **Modularity (Advisory < 1000 LOC):** Keep source files modular (healthy range: **150 - 500 lines**, advisory ceiling **1000 lines**) with clear separation between I/O, domain logic, and persistence.`;
  }

  if (effectiveTier === 'strict') {
    return `## Non-Negotiable Best Practices

- **The Strict Verification Pyramid (Blocking Gates):**
  Validate every code change in strict order before promotion:
  1. Strict typechecking (\`tsc --noEmit\`, 0 errors).
  2. Headless unit & integration tests (\`npm test\`).
  3. Spec & backlog consistency checks (\`playbook gate <ID>\`).
  4. Strict static audits: \`npx -y @gripm/playbook audit --strict\`, \`npx -y @gripm/playbook audit-repo --strict\`, \`npx -y @gripm/playbook check-loc --strict\` (< 1000 LOC hard gate).
  5. Production build (\`npm run build\`).
  > [!CAUTION]
  > **Anti-Browser-Subagent Inefficiency:** Prohibited to invoke browser automation for logic, state, API contracts, or persistence that can be audited headlessly in milliseconds.
- **Controlled Inputs & Security:** Every form input has a defined initial value (never \`undefined\`); validate and sanitize at boundaries, enforce server-side authorization, and never expose secrets.
- **Mobile First & Ergonomics:** Minimum interactive tap target of **44x44px**, visible focus rings for keyboard navigation, and zero horizontal overflow at 375px/390px.
- **Strict Modularity (< 1000 LOC Hard Ceiling):** Enforce strict separation of presentation/UI, pure domain logic, infrastructure/persistence, and state management. Source files >= 1000 LOC block strict gates.`;
  }

  return `## Non-Negotiable Best Practices

- **The Verification Pyramid (Zero-Waste Testing):**
  Validate every code change in strict order:
  1. Strict typechecking (e.g. \`tsc --noEmit\`, 0 errors).
  2. Headless unit & integration tests (e.g. \`npm test\`).
  3. Spec & backlog consistency checks (\`playbook gate <ID>\` or \`playbook verify\`).
  4. Static checks: \`npx -y @gripm/playbook audit\`, \`npx -y @gripm/playbook check-loc\`, \`npx -y @gripm/playbook audit-repo\`.
  5. Production build (e.g. \`npm run build\`).
  > [!CAUTION]
  > **Anti-Browser-Subagent Inefficiency:** Prohibited to invoke browser automation for logic, state, API contracts, or persistence that can be audited headlessly in milliseconds.
- **Controlled Inputs & Security:** Every form input has a defined initial value (never \`undefined\`); validate and sanitize inputs at application boundaries and never expose secrets.
- **Mobile First & Ergonomics:** Minimum interactive tap target of **44x44px**, visible focus rings for keyboard navigation, and no horizontal page overflow on small screens (375px/390px).
- **Modularity (Ceiling < 1000 LOC):** Keep source files under **1000 lines of code** (healthy range: **150 - 500 lines**). \`check-loc\` runs in advisory mode by default so the PO arbitrates refactoring priority.`;
}

export function renderTierGitSection({ tier = 'standard', commitLanguage = 'en' } = {}) {
  const effectiveTier = normalizeTier(tier);
  const commitRule = formatAdapterCommitRule(commitLanguage, effectiveTier);

  if (effectiveTier === 'lite') {
    return `## Git Discipline - Commits & Pushes

- **NEVER** execute a git commit or push without explicit verbal authorization from the user for **each** action. Words like *"looks good"*, *"ok"*, *"proceed"* mean **implement code only**.
- **Commit Format & Language:** ${commitRule}
- **Lightweight Flow:** No mandatory \`dev -> main\` release ceremony or backlog file bundling is required in \`lite\` mode.
- **Parallel Safety:** Check \`git status\` before editing; never revert or discard foreign uncommitted work in a shared tree.`;
  }

  if (effectiveTier === 'strict') {
    return `## Git Discipline - Commits & Pushes

> [!CAUTION]
> **The canonical git policy lives in [.agents/rules/git-workflow.md](.agents/rules/git-workflow.md).** Read it before any \`git commit\` or \`git push\`.

- **NEVER** execute a git commit or push without explicit verbal authorization from the user for **each** action. Words like *"looks good"*, *"ok"*, *"proceed"* mean **implement code only**.
- **Commit Format & Language:** ${commitRule}
- **Multi-Agent Parallelism & Worktree Lease Enforcement:** Prohibited to run \`git checkout\` or \`git restore\` in the primary working tree while another agent is active. When detecting foreign \`claimed_by\` leases or in-flight uncommitted changes, self-isolate immediately in a worktree (\`git worktree add -b <branch> ../<repo>-<task>\`).
- **Mandatory Release Ceremony (\`dev -> main\`):** Production releases promote strictly from \`main\` following [\`.agents/skills/release-management/SKILL.md\`](.agents/skills/release-management/SKILL.md).`;
  }

  return `## Git Discipline - Commits & Pushes

> [!NOTE]
> **Detailed git rules live in [.agents/rules/git-workflow.md](.agents/rules/git-workflow.md) (when installed).**

- **NEVER** execute a git commit or push without explicit verbal authorization from the user for **each** action. Words like *"looks good"*, *"ok"*, *"proceed"* mean **implement code only**.
- **Commit Format & Language:** ${commitRule}
- **Parallel Peer Safety:** Prohibited to run \`git checkout\` or \`git restore\` in the primary working tree while another agent is active; isolate parallel work via \`git worktree add -b <branch> ../<repo>-<task>\` when foreign \`claimed_by\` or uncommitted changes are present.`;
}
