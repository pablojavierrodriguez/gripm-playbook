# ADR-003: Minimalist Deterministic `init` Default, Direct Opt-In Flags, and Test-Integrity Anti-Gaming Gates

- **Status:** Accepted
- **Date:** 2026-12-25
- **Related Work:** `PLAY-118`, `PLAY-119`

---

## Context

By `v3.2.0`, `npx @gripm/playbook init` had accumulated multiple overlapping configuration axes (`--tier lite|standard|strict`, `--preset`, `--mode`, `--methodology`, `--skills`, `--scripts`, `--docs`). New users running `init` were forced to understand internal taxonomy before getting immediate value, and the onboarding wizard risked injecting governance ceremony (role skills, sprint templates, backlog structures) into repositories that only wanted deterministic quality controls for AI coding agents.

In parallel, real-world agent sessions showed a recurring failure mode that existing `anti-slop` suppression checks (`SLOP-001`..`SLOP-003`) did not catch: agents making failing test suites "pass green" by adding `.skip`/`.only`/`test.todo` or silently deleting `expect(...)` / `assert.*` calls in modified test files.

## Decision Drivers

1. **Deterministic control over bureaucracy:** Default setup must deliver immediate, enforceable guardrails (Verification Pyramid, LOC ceilings, anti-slop, git safety) with minimal prompt and file footprint (`AGENTS.md` < 80 LOC).
2. **Zero breaking changes for existing users:** Repositories already initialized with `--tier`, `--preset`, or `--mode` must continue to sync cleanly without losing customizations or breaking scripts.
3. **Standard, self-explanatory CLI ergonomics:** Opt-in capabilities should use direct boolean flags (`--board`, `--sprints`, `--roles`, `--ci`) rather than redundant prefixes (`--with-*`) or opaque tier names.
4. **Mechanical anti-gaming enforcement:** Test-integrity violations must fail deterministically in `verify` and `audit-repo`, with `playbook explain` and SARIF 2.1.0 coverage.

## Options Considered

1. **Keep the 3-tier model (`lite` / `standard` / `strict`) and add more sub-flags:** Rejected. Tiers bundle unrelated decisions (e.g., backlog tracking vs. strict gates vs. sprints) and confuse first-time adopters.
2. **Remove all optional modules (board, sprints, roles, CI) from `init`:** Rejected. Teams adopting full multi-agent workflows still need a clean, reproducible way to enable those modules.
3. **Single minimalist deterministic default + 4 direct opt-in flags + mechanical `SLOP-004`/`SLOP-005` checks (Chosen):** Gives every repository lean deterministic controls out of the box, lets teams opt in to `--board`, `--sprints`, `--roles`, and `--ci` independently, preserves legacy flags silently, and closes the test-gaming loophole mechanically.

## Decision

1. **`playbook init` defaults to a single minimalist deterministic profile (`PLAY-118`):**
   - Installs minimal `AGENTS.md` (< 80 LOC), mechanical `package.json` gate scripts (`MINIMAL_SCRIPTS`), detected/selected harness adapter, auto-detected stack packs, and the target repository sha256 lockfile.
   - Exposes 4 direct opt-in flags: `--board`, `--sprints`, `--roles`, `--ci`.
   - Retains silent backwards compatibility for legacy flags (`--tier`, `--preset`, `--mode`, `--methodology`, `--skills`, `--scripts`, `--docs`) and preserves existing installations during `playbook sync`.
2. **Mechanical test-integrity anti-gaming rules (`PLAY-119`):**
   - `SLOP-004` (`error`): flags newly added `.skip`, `.only`, `xit`, `xdescribe`, `xtest`, `fit`, `fdescribe`, `test.todo`, or `it.todo` in test file diff hunks.
   - `SLOP-005` (`warning`, escalated in `--strict`): flags modified test files with a net reduction in `assert.*` / `expect(` assertions.
   - Both codes are registered in `scripts/lib/error-catalog.mjs` for `playbook explain` and SARIF 2.1.0 export.

## Consequences

### Positive
- First-time `npx @gripm/playbook init` produces a clean, predictable, low-noise repository setup.
- Pure Kanban repos never receive sprint templates unless `--sprints` is explicitly passed.
- Agents can no longer silently pass verification gates by skipping tests or deleting assertions.
- Existing installations upgrade smoothly via `npx @gripm/playbook sync` with zero breaking changes.

### Negative
- Maintaining silent backwards-compatibility aliases for legacy flags adds a small parsing layer in `scripts/lib/selection.mjs` until a future major version deprecates them.
- `SLOP-005` uses diff-level assertion counting, which can emit a warning during legitimate test refactors that consolidate duplicate assertions (mitigated by keeping it a warning by default and allowing intentional justification in PR review).

## References

- [`scripts/init.mjs`](../../scripts/init.mjs)
- [`scripts/lib/selection.mjs`](../../scripts/lib/selection.mjs)
- [`scripts/lib/anti-slop.mjs`](../../scripts/lib/anti-slop.mjs)
- [`scripts/lib/error-catalog.mjs`](../../scripts/lib/error-catalog.mjs)
