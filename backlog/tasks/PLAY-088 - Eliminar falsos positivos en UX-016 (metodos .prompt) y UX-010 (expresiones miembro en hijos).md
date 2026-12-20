---
id: PLAY-088
title: "Eliminar falsos positivos en UX-016 (metodos .prompt) y UX-010 (expresiones miembro en hijos)"
status: done
created_date: '2026-11-19'
updated_date: '2026-12-20'
labels:
  - "audit-ux"
  - "ux-010"
  - "ux-016"
  - "jsx-parser"
dependencies: []
priority: high
type: bug
claimed_by: "antigravity:38694881-ab80-46fd-b00d-76f31f81922b"
releasedAt: "v3.0.0"
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
### Problem Statement
Two static UX audit false positives surfaced in real consumer usage of `@gripm/playbook@2.11.0`:
1. `UX-016` in `scripts/ux-rules.json` matches `"prompt("`, `"confirm("`, and `"alert("` as raw substrings via `lineMatches()`, causing standard PWA `BeforeInstallPromptEvent` calls (`deferredPrompt.prompt()`) and component method calls (`modal.confirm()`) to trigger blocking native dialog warnings. Note that adding `".prompt("` to `unlessLine` is invalid because it would also suppress `window.prompt(`.
2. `UX-010` in `scripts/lib/ux-jsx-parser.cjs` (`isTextExpression`) only accepts single identifiers (`^[A-Za-z_$][\w$]*$`), causing accessible buttons with dynamic member labels like `<button><Icon /><span>{item.name}</span></button>` or `{user?.displayName}` to be falsely reported as icon-only buttons without `aria-label`.

### Bounded Scope & Decisions (Gate R1)
- **In-Scope:**
  - Add regex matcher support (`lineRegex` / `alsoContentRegex`) to `lineMatches()` in `scripts/lib/ux-jsx-parser.cjs` and update `scripts/lib/catalog-validator.mjs` / `scripts/ux-rules.json` schema documentation accordingly.
  - Scope `UX-016` in `scripts/ux-rules.json` to match bare global calls (`prompt(`, `confirm(`, `alert(`) or `window.` / `globalThis.` / `self.` prefixed calls without matching arbitrary object method calls like `deferredPrompt.prompt()`.
  - Extend `isTextExpression()` in `scripts/lib/ux-jsx-parser.cjs` to accept dotted / optional-chaining member expressions (`^[A-Za-z_$][\w$]*(?:\??\.[A-Za-z_$][\w$]*)*$`) matching label semantics (`label|title|text|name|caption|heading|message|placeholder|summary|subtitle`) and `??` / `||` fallbacks whose fallback branch is a text expression.
  - Keep existing sensitivity guards (`{cond && 'texto'}`, `{cond && <span>texto</span>}`, `{items.map(...)}`) green and add regression tests in `tests/audit-ux.test.mjs`.
- **Out-of-Scope:**
  - Creating new `UX-NNN` rule IDs or changing `UX-010` / `UX-016` severities.

### Technical Blast Radius
- `scripts/lib/ux-jsx-parser.cjs` (`lineMatches`, `isTextExpression`)
- `scripts/lib/catalog-validator.mjs` (if check keys are validated)
- `scripts/ux-rules.json` (`UX-016`, `authoring.checkSemantics`)
- `tests/audit-ux.test.mjs` and fixtures under `tests/fixtures/`
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria

<!-- AC:BEGIN -->
- [x] #1 lineMatches() in scripts/lib/ux-jsx-parser.cjs supports regex pattern matchers (e.g. lineRegex / alsoContentRegex) documented in scripts/ux-rules.json authoring.checkSemantics.
- [x] #2 UX-016 flags window.prompt(), globalThis.prompt(), self.prompt(), and bare prompt()/confirm()/alert() calls while ignoring receiver method calls such as deferredPrompt.prompt(), modal.confirm(), or toast.alert().
- [x] #3 isTextExpression() in scripts/lib/ux-jsx-parser.cjs recognizes dotted and optional-chaining member expressions with label semantics (e.g. {item.name}, {user?.displayName}, {props.label}) and nullish/logical fallback labels (?? / ||) without suppressing {cond && 'text'}, {cond && <span>text</span>}, or .map(...) regressions.
- [x] #4 Regression tests in tests/audit-ux.test.mjs verify both UX-016 (deferredPrompt.prompt vs window.prompt/prompt) and UX-010 ({item.name} vs unlabelled controls), and npm run check:all exits with code 0.
<!-- AC:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Add `lineRegex` and `alsoContentRegex` support in `scripts/lib/ux-jsx-parser.cjs` (`lineMatches`) and document them in `scripts/ux-rules.json` (`authoring.checkSemantics`).
2. Update `UX-016` in `scripts/ux-rules.json` to use receiver-aware regex matching `(?:^|[^\w$.])(?:window\.|globalThis\.|self\.)?(?:confirm|alert|prompt)\s*\(`.
3. Update `isTextExpression()` in `scripts/lib/ux-jsx-parser.cjs` to support dotted/optional-chaining member labels (`{item.name}`, `{user?.displayName}`, `{props.label}`) and `??` / `||` fallback text expressions while keeping `&&` and arrow callbacks rejected.
4. Add unit/fixture tests in `tests/audit-ux.test.mjs` for `deferredPrompt.prompt()`, `window.prompt()`, `prompt()`, `<button><Icon /><span>{item.name}</span></button>`, and negative controls; run `npm run check:all`.
<!-- SECTION:PLAN:END -->
