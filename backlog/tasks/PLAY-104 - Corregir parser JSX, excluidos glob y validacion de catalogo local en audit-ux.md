---
id: PLAY-104
title: "Corregir parser JSX, excluidos glob y validacion de catalogo local en audit-ux"
status: done
created_date: '2026-12-02'
updated_date: '2026-12-20'
labels:
  - "audit-ux"
  - "parser"
  - "bug"
dependencies:
  - "PLAY-088"
priority: high
type: bug
milestone: "v3.0.0"
claimed_by: "antigravity:pe-play-104"
releasedAt: "v3.0.0"
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
### Problem Statement
Four pre-existing defects in production (`origin/main` v2.11.0) affect the static UX auditor:
1. **Operator precedence bug in `loadCatalog()`** (`scripts/lib/ux-catalog.cjs` L308-310): rejects valid local rules defined with `alsoContent` / `lineRegex` / `alsoContentRegex` when `line` is omitted (diverging from `catalog-validator.mjs`).
2. **Broken `**/` glob compilation in `compileExcludes()`** (`scripts/lib/ux-catalog.cjs` L170-182): `**/generated/*.tsx` (the exact example in `README.md`) fails to match root-level `generated/foo.tsx`.
3. **`findTagEnd()` blind spot on braces inside quotes** (`scripts/lib/ux-jsx-parser.cjs` L58-72): `<button onClick={() => alert("}")} aria-label="close">` returns `-1`, silently skipping the JSX element.
4. **Malformed `--update-baseline --format json` output** (`scripts/audit-ux-code.cjs` L330): passes `src: srcDir` instead of `srcDir` and omits `summary`.

### Bounded Scope
- Fix all four defects in `scripts/lib/ux-catalog.cjs`, `scripts/lib/ux-jsx-parser.cjs`, and `scripts/audit-ux-code.cjs`.
- Align `.agents/skills/code-level-ux-auditor/SKILL.md` (+ `skills/code-level-ux-auditor/SKILL.md`) documentation if needed.
- Add mutation-verified regression tests in `tests/audit-ux.test.mjs` and `tests/exports.test.mjs`.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria

<!-- AC:BEGIN -->
- [x] #1 `loadCatalog()` in `scripts/lib/ux-catalog.cjs` accepts valid local rules declaring any supported detection signature (`line`, `alsoContent`, `lineRegex`, `alsoContentRegex`) in parity with `catalog-validator.mjs`.
- [x] #2 `compileExcludes()` / `globToRegExpSource()` in `scripts/lib/ux-catalog.cjs` matches both root-level (`generated/foo.tsx`) and nested (`src/generated/foo.tsx`) paths for `**/generated/*.tsx`.
- [x] #3 `findTagEnd()` in `scripts/lib/ux-jsx-parser.cjs` respects quoted strings and escape sequences inside `{ ... }` JSX attribute expressions so `<button onClick={() => alert("}")} aria-label="close">` resolves accurately.
- [x] #4 `audit-ux-code.cjs --update-baseline --format json` outputs valid `src` and `summary` fields matching the JSON schema.
- [x] #5 Documentation in `.agents/skills/code-level-ux-auditor/SKILL.md` (+ `skills/code-level-ux-auditor/SKILL.md`) is aligned and `node --test tests/audit-ux.test.mjs tests/exports.test.mjs` passes with exit 0.
<!-- AC:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Fix `loadCatalog()` precedence and `globToRegExpSource()` in `scripts/lib/ux-catalog.cjs`.
2. Fix quoted-string handling inside `{ ... }` in `findTagEnd()` in `scripts/lib/ux-jsx-parser.cjs`.
3. Fix `printJson()` payload for `--update-baseline --format json` in `scripts/audit-ux-code.cjs`.
4. Update `code-level-ux-auditor/SKILL.md` (+ mirror) if needed and add regression tests in `tests/audit-ux.test.mjs` and `tests/exports.test.mjs`.
<!-- SECTION:PLAN:END -->
