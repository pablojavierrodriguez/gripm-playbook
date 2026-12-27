/**
 * scripts/lib/error-catalog.mjs
 *
 * Canonical diagnostic error code catalog (PLAY-098 & PLAY-099).
 * Provides deterministic, token-efficient error codes, human-readable explanations,
 * and SARIF v2.1.0 serialization for CI / GitHub Code Scanning / AI agents.
 */

export const ERROR_CATALOG = [
  {
    code: 'GATE-001',
    category: 'gate',
    severity: 'error',
    title: 'Invalid state for requested transition',
    invariant: 'STATE_MACHINE § Transitions (T0 draft -> doing, T1 doing -> review, T2 review -> ready)',
    summary: 'The task status does not match the required source state for the requested gate transition.',
    example: 'Running `playbook gate PLAY-098` while task status is `doing` instead of `review`.',
    remediation: [
      'Check the task frontmatter `status:` field.',
      'Advance through the canonical sequence: `draft -> doing -> review -> ready`.',
      'Run `playbook gate submit <ID>` before `playbook gate <ID>`.',
    ],
  },
  {
    code: 'GATE-002',
    category: 'gate',
    severity: 'error',
    title: 'Anti-self-certification violation',
    invariant: 'TEAM_PLAYBOOK § Context Isolation Contract (claimed_by != certifying actor)',
    summary: 'The actor running T2 certification matches `claimed_by` in the task frontmatter.',
    example: 'Task has `claimed_by: antigravity:abc` and the same session invokes `gate-qa`.',
    remediation: [
      'Dispatch certification to an isolated clean-context QA sub-agent or peer session.',
      'Pass the independent actor identity via `--by <provider:id>` or fresh session env.',
    ],
  },
  {
    code: 'GATE-003',
    category: 'gate',
    severity: 'error',
    title: 'Unchecked or malformed acceptance criteria',
    invariant: 'STATE_MACHINE § Gate R1 & T2 AC Verification',
    summary: 'Acceptance criteria block is missing, empty, or still has unchecked (`- [ ]`) items.',
    example: '`- [ ] #2 Add unit tests` remains unchecked when running `playbook gate <ID>`.',
    remediation: [
      'Ensure `<!-- AC:BEGIN -->` and `<!-- AC:END -->` wrap non-empty checklist items.',
      'Verify every criterion with executable evidence and mark each `- [x]` before certification.',
    ],
  },
  {
    code: 'GATE-004',
    category: 'gate',
    severity: 'error',
    title: 'Unresolved or missing task dependency',
    invariant: 'STATE_MACHINE § Dependency Integrity',
    summary: 'A declared dependency in `dependencies:` does not exist or is not in `ready`/`done`.',
    example: '`dependencies: [PLAY-010]` where `PLAY-010` is still in `doing` or missing.',
    remediation: [
      'Complete and certify blocking dependencies to `ready` or `done` first.',
      'Or remove obsolete IDs from the `dependencies:` array if no longer required.',
    ],
  },
  {
    code: 'GATE-005',
    category: 'gate',
    severity: 'error',
    title: 'Release or terminal reason metadata mismatch',
    invariant: 'STATE_MACHINE § Anti-State-Lie (done <-> releasedAt, blocked/dismissed reason)',
    summary: 'Task declares `done` without `releasedAt`, `releasedAt` on a non-`done` task, or missing `blocked_reason`/`dismissed_reason`.',
    example: 'Task is `status: review` with `releasedAt: "v3.0.0"`, or `status: blocked` without `blocked_reason`.',
    remediation: [
      'Only set `releasedAt` when a release is deployed and the task moves `ready -> done`.',
      'Always provide `blocked_reason` for `blocked` and `dismissed_reason` for `dismissed` (and remove when leaving those states).',
    ],
  },
  {
    code: 'GATE-006',
    category: 'gate',
    severity: 'error',
    title: 'Malformed or ambiguous task frontmatter',
    invariant: 'STATE_MACHINE § Task Schema Integrity',
    summary: 'YAML frontmatter is missing/unclosed, lacks `id`, has duplicate keys, or nests `dependencies`.',
    example: 'Two `status:` lines in the same frontmatter or missing closing `---`.',
    remediation: [
      'Ensure valid top-level YAML frontmatter delimited by `---` with a unique `id`.',
      'Remove duplicate keys and keep `dependencies:` at top level.',
    ],
  },
  {
    code: 'GATE-007',
    category: 'gate',
    severity: 'error',
    title: 'Duplicate task ID collision',
    invariant: 'STATE_MACHINE § Unique Task Identity',
    summary: 'Two or more files in `backlog/tasks/` declare the exact same `id`.',
    example: '`PLAY-050 - A.md` and `PLAY-050 - B.md` both declare `id: PLAY-050`.',
    remediation: [
      'Assign a unique ID to one of the files or remove the duplicate task file.',
      'Re-run `playbook gate` after resolving the collision.',
    ],
  },
  {
    code: 'GATE-008',
    category: 'gate',
    severity: 'error',
    title: 'Invalid task priority value',
    invariant: 'STATE_MACHINE § Priority Vocabulary (high | medium | low)',
    summary: 'Frontmatter `priority` is outside the allowed canonical set.',
    example: '`priority: urgent` instead of `high`, `medium`, or `low`.',
    remediation: [
      'Set `priority` in YAML frontmatter to `high`, `medium`, or `low`.',
    ],
  },
  {
    code: 'GATE-009',
    category: 'gate',
    severity: 'error',
    title: 'Task file not found',
    invariant: 'STATE_MACHINE § Tracked Task Resolution',
    summary: 'The requested task ID or path could not be resolved in `backlog/tasks/`.',
    example: 'Running `playbook gate PLAY-999` when no matching file exists.',
    remediation: [
      'Verify the task ID or pass the explicit path to the task Markdown file.',
      'Use `playbook verify` / `gate --diff` for taskless standalone verification.',
    ],
  },
  {
    code: 'GATE-010',
    category: 'gate',
    severity: 'error',
    title: 'Verification pyramid failed or empty',
    invariant: 'QA_AUDITOR § Verification Pyramid',
    summary: 'One or more blocking pyramid steps failed, or zero verification scripts ran.',
    example: 'Headless tests or static UX audit exited non-zero during `playbook gate`.',
    remediation: [
      'Inspect the failing step output and fix the underlying defect.',
      'Ensure `package.json` defines executable verification scripts (`test`, `validate`, etc.).',
    ],
  },
  {
    code: 'SLOP-001',
    category: 'slop',
    severity: 'error',
    title: 'Type evasion via chained cast (as unknown as / as any as)',
    invariant: 'PRINCIPAL_ENGINEER § Strict Typing & Anti-Slop',
    summary: 'Production code diff introduces a double cast bypassing the TypeScript type checker.',
    example: '`const user = payload as unknown as User;` in `src/auth.ts`.',
    remediation: [
      'Replace chained casts with a runtime type guard, schema parser (e.g. Zod), or proper generic.',
    ],
  },
  {
    code: 'SLOP-002',
    category: 'slop',
    severity: 'error',
    title: 'Quality suppression added in production code',
    invariant: 'PRINCIPAL_ENGINEER § Zero-Suppression Hygiene',
    summary: 'Production code introduces TypeScript or ESLint suppression directives.',
    example: 'Adding a suppression directive (`@' + 'ts-ignore` or `eslint-' + 'disable`) to silence an error.',
    remediation: [
      'Fix the root type or lint violation instead of suppressing the checker.',
      'If genuinely unavoidable, use `@ts-expect-error` with an explicit justification or narrow scope.',
    ],
  },
  {
    code: 'SLOP-003',
    category: 'slop',
    severity: 'error',
    title: 'File line-count ceiling exceeded (>= 1000 LOC)',
    invariant: 'AGENTS.md § Modularity Ceiling (< 1000 LOC)',
    summary: 'A source file meets or exceeds the 1000-line ceiling under `--strict` enforcement.',
    example: '`src/Dashboard.tsx` grew to 1,042 lines.',
    remediation: [
      'Decompose the file along layer boundaries (UI, pure domain logic, persistence, hooks) into modules of 150 - 500 LOC.',
      'Or run without `--strict` if the PO explicitly deferred the refactor to a backlog item.',
    ],
  },
  {
    code: 'SLOP-004',
    category: 'slop',
    severity: 'error',
    title: 'Test skip or focus directive introduced in diff',
    invariant: 'QA_AUDITOR § Anti-Gaming Test Integrity',
    summary: 'A test file diff introduces .skip, .only, xit, xdescribe, xtest, fit, fdescribe, or .todo directives that bypass test execution.',
    example: 'Adding `test.skip("auth flow", ...)` or `it.only(...)` in `tests/auth.test.mjs`.',
    remediation: [
      'Remove the skip, focus, or todo directive and fix the underlying test or production defect.',
      'Never bypass failing tests to force a green verification gate.',
    ],
  },
  {
    code: 'SLOP-005',
    category: 'slop',
    severity: 'error',
    title: 'Net test assertion removal detected in diff',
    invariant: 'QA_AUDITOR § Anti-Gaming Test Integrity',
    summary: 'A modified test file removes more assertions (`assert.*`, `expect(...)`) than it adds, weakening verification coverage.',
    example: 'Deleting `assert.equal(res.status, 200)` in `tests/api.test.mjs` without replacing it.',
    remediation: [
      'Restore or replace the removed assertions so behavioral coverage is preserved.',
      'If a deprecated behavior is intentionally removed, align with the PO and update the test specification explicitly.',
    ],
  },
  {
    code: 'DRIFT-001',
    category: 'drift',
    severity: 'warning',
    title: 'Spec-to-Code Drift: missing referenced file or directory',
    invariant: 'PLAY-099 § Living Documentation Accuracy',
    summary: 'A living doc (ADR, ARCHITECTURE.md, rule, DOMAIN.md, or active task) cites a repo path that does not exist on disk.',
    example: '`docs/ARCHITECTURE.md` references `scripts/old-runner.mjs` after it was renamed.',
    remediation: [
      'Update the document to point to the current path, or mark an obsolete ADR as Superseded / Deprecated.',
    ],
  },
  {
    code: 'DRIFT-002',
    category: 'drift',
    severity: 'warning',
    title: 'Spec-to-Code Drift: missing npm script reference',
    invariant: 'PLAY-099 § Living Documentation Accuracy',
    summary: 'A living doc invokes `npm run <script>` that is not defined in `package.json`.',
    example: '`.agents/rules/workflow.md` instructs `npm run check:legacy` which was removed.',
    remediation: [
      'Update the documented command to an existing `package.json` script or restore the script.',
    ],
  },
  {
    code: 'DRIFT-003',
    category: 'drift',
    severity: 'warning',
    title: 'Task scope drift: declared file untouched by git diff',
    invariant: 'PLAY-099 § Task Scope Alignment',
    summary: 'A path listed in task frontmatter `scope`/`files` was not modified in the current git diff.',
    example: 'Task declares `files: [src/auth.ts]` but git diff never touched `src/auth.ts`.',
    remediation: [
      'Verify whether part of the task was missed, or update the task `scope`/`files` frontmatter to reflect reality.',
    ],
  },
  {
    code: 'DRIFT-004',
    category: 'drift',
    severity: 'warning',
    title: 'Task scope drift: git diff modified files outside declared scope',
    invariant: 'PLAY-099 § Task Scope Alignment',
    summary: 'The current git diff modified code files outside the task frontmatter `scope`/`files` list.',
    example: 'Task declares `files: [src/auth.ts]` but diff also edited `src/billing.ts`.',
    remediation: [
      'Update the task `scope`/`files` frontmatter if the extra change is intentional, or revert out-of-scope edits.',
    ],
  },
  {
    code: 'HARNESS-001',
    category: 'harness',
    severity: 'warning',
    title: 'Instruction file bloat exceeds line budget',
    invariant: 'PLAY-122 § Lean Harness Instructions (<= 150 lines warn, <= 300 lines error)',
    summary: 'A repository instruction file (`AGENTS.md`, `CLAUDE.md`, `.cursorrules`, `.github/copilot-instructions.md`) is oversized and inflates every agent turn.',
    example: '`AGENTS.md` has 340 lines repeating discoverable repo layout and generic coding advice.',
    remediation: [
      'Trim the root instruction file to non-discoverable facts, verification commands, and pointers to on-demand docs.',
      'Move detailed role workflows or domain references into opt-in skills or linked docs.',
    ],
  },
  {
    code: 'HARNESS-002',
    category: 'harness',
    severity: 'warning',
    title: 'Excessive all-caps compliance boosters in instruction prose',
    invariant: 'PLAY-122 § Deterministic Controls Over Prose Shouting',
    summary: 'Instruction prose relies heavily on all-caps boosters (`MUST`, `NEVER`, `CRITICAL`, `PROHIBITED`, `ALWAYS`, `NUNCA`, `PROHIBIDO`, `OBLIGATORIO`) outside code fences.',
    example: '`AGENTS.md` repeats `NEVER` and `MUST` 16 times instead of enforcing checks mechanically.',
    remediation: [
      'Replace prose shouting with deterministic checks (`playbook verify`, `playbook hooks install`, linters, or tests).',
      'Rewrite remaining human guidance in calm, concise imperative prose.',
    ],
  },
  {
    code: 'HARNESS-003',
    category: 'harness',
    severity: 'error',
    title: 'Broken repository path or npm script reference in instruction file',
    invariant: 'PLAY-122 § Verified Instruction References',
    summary: 'A backticked repo path or `npm run <script>` referenced in an instruction file does not exist on disk or in `package.json`.',
    example: '`AGENTS.md` instructs `npm run check:legacy` or points to `scripts/removed.mjs`.',
    remediation: [
      'Update or remove stale paths and `npm run` script references so agents never invoke nonexistent commands.',
      'Re-run `playbook audit-harness --strict` to confirm zero broken references.',
    ],
  },
  {
    code: 'HARNESS-004',
    category: 'harness',
    severity: 'warning',
    title: 'MCP configuration bloat (> 5 eager servers)',
    invariant: 'PLAY-122 § Bounded MCP Context Footprint',
    summary: 'A project MCP config (`.mcp.json`, `.cursor/mcp.json`, `.vscode/mcp.json`) registers more than 5 eager MCP servers, inflating tool schemas on every turn.',
    example: '`.mcp.json` defines 8 MCP servers loaded unconditionally at session start.',
    remediation: [
      'Keep <= 5 essential project MCP servers and disable or scope rarely used servers.',
      'Prefer lightweight CLI commands over eager MCP servers when deterministic tools suffice.',
    ],
  },
  {
    code: 'HARNESS-005',
    category: 'harness',
    severity: 'warning',
    title: 'Duplicate full instruction files across harnesses',
    invariant: 'PLAY-122 § Single Canonical Instruction Source',
    summary: 'Two or more non-symlinked instruction files (`AGENTS.md`, `CLAUDE.md`, `.cursorrules`, `.github/copilot-instructions.md`) each exceed 80 lines and risk drifting apart.',
    example: 'Both `AGENTS.md` (120L) and `CLAUDE.md` (115L) maintain separate copies of repo rules.',
    remediation: [
      'Keep `AGENTS.md` as the single canonical instruction file and make secondary harness files thin pointers or symlinks.',
      'Run `playbook init` to regenerate thin adapters that delegate to `AGENTS.md`.',
    ],
  },
];

const BY_CODE = new Map(ERROR_CATALOG.map((entry) => [entry.code.toUpperCase(), entry]));

export function getErrorCode(code) {
  if (!code || typeof code !== 'string') return null;
  return BY_CODE.get(code.trim().toUpperCase()) || null;
}

export function listErrorCodes(category = null) {
  if (!category) return [...ERROR_CATALOG];
  const norm = String(category).trim().toLowerCase();
  return ERROR_CATALOG.filter((e) => e.category === norm);
}

export function createDiagnostic(code, message, extra = {}) {
  const meta = getErrorCode(code);
  return {
    code: meta ? meta.code : String(code || 'GATE-001'),
    severity: extra.severity || meta?.severity || 'error',
    message: String(message || meta?.title || ''),
    file: extra.file || null,
    line: Number.isInteger(extra.line) && extra.line > 0 ? extra.line : null,
    hint: extra.hint || (meta?.remediation?.[0] ?? null),
  };
}

export function formatDiagnosticText(diag) {
  if (typeof diag === 'string') return diag;
  const loc = diag.file ? ` (${diag.file}${diag.line ? `:${diag.line}` : ''})` : '';
  return `[${diag.code}] ${diag.message}${loc}`;
}

export function toSarifLog(toolName, diagnostics = [], version = '3.0.0') {
  const usedCodes = new Set(diagnostics.map((d) => d.code).filter(Boolean));
  const rules = [...usedCodes].map((code) => {
    const meta = getErrorCode(code);
    return {
      id: code,
      name: meta ? meta.title : code,
      shortDescription: { text: meta ? meta.title : code },
      fullDescription: { text: meta ? meta.summary : code },
      help: {
        text: meta ? meta.remediation.join(' ') : `Run \`playbook explain ${code}\` for remediation.`,
      },
      defaultConfiguration: {
        level: meta?.severity === 'warning' ? 'warning' : 'error',
      },
    };
  });

  const results = diagnostics.map((d) => {
    const result = {
      ruleId: d.code || 'GATE-001',
      level: d.severity === 'warning' ? 'warning' : 'error',
      message: { text: d.message },
    };
    if (d.file) {
      result.locations = [
        {
          physicalLocation: {
            artifactLocation: { uri: String(d.file).replace(/\\/g, '/') },
            ...(d.line ? { region: { startLine: d.line } } : {}),
          },
        },
      ];
    }
    return result;
  });

  return {
    $schema: 'https://json.schemastore.org/sarif-2.1.0.json',
    version: '2.1.0',
    runs: [
      {
        tool: {
          driver: {
            name: toolName || '@gripm/playbook',
            version,
            informationUri: 'https://github.com/pablojavierrodriguez/gripm-playbook',
            rules,
          },
        },
        results,
      },
    ],
  };
}

export function buildAuditSarif(report, resolvedMax) {
  const criticalLoc = (report?.loc?.violations || []).filter((v) => v.status === 'error' || v.lines >= resolvedMax);
  const suppressions = report?.quality?.suppressions || [];
  const diags = [
    ...criticalLoc.map((v) => createDiagnostic('SLOP-003', `File has ${v.lines} LOC (>= ${resolvedMax})`, { file: v.file })),
    ...suppressions.map((s) => createDiagnostic('SLOP-002', `Quality suppression "${s.type}"`, { file: s.file, line: s.line })),
    ...(report?.drift?.diagnostics || []),
  ];
  return toSarifLog('@gripm/playbook audit-repo', diags);
}

export function emitGateMachineOutput(format, payload) {
  if (format === 'sarif') {
    const sarifDiags = [...(payload.diagnostics || []), ...(payload.extraSarifDiagnostics || [])];
    console.log(JSON.stringify(toSarifLog('@gripm/playbook gate', sarifDiags), null, 2));
    return true;
  }
  if (format === 'json') {
    const { extraSarifDiagnostics: _ignored, ...jsonPayload } = payload;
    console.log(JSON.stringify(jsonPayload, null, 2));
    return true;
  }
  return false;
}
