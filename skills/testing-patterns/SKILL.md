---
name: testing-patterns
description: Verification Pyramid testing patterns for Vitest, Jest, React Testing Library user-event integration, Playwright physical hit-testing, deterministic timeouts, and zero hanging handles. Use when writing, auditing, or fixing automated tests.
---

# Testing Patterns

Fast, deterministic, non-flaky verification aligned with the Verification Pyramid.

---

## 1. Pyramid Order: Headless First, Browser Last

1. **Pure unit & domain tests (`node --test` / `vitest` / `jest` / `pytest`):** Test invariants, parsers, state reducers, and edge cases in milliseconds with zero DOM or network overhead.
2. **Headless component & API integration tests (React Testing Library / Supertest / `httpx`):**
   - Use `@testing-library/react` with `@testing-library/user-event` (`const user = userEvent.setup()`) to simulate real user flows (typing, tabbing, selecting, submitting).
   - **Wrap rendered UI trees in `<React.StrictMode>` by default:** Pass `{ wrapper: React.StrictMode }` (or use a shared test `render` helper that wraps `<React.StrictMode>`) so React double-invokes state updaters and effects, immediately catching impure `setState(prev => ...)` callbacks (ID generation, storage/cache writes, network sync, or cross-store mutations).
   - Query by accessible semantics first (`getByRole`, `getByLabelText`, `getByText`), never brittle CSS selectors or internal component state.
   - Verify validation errors, optimistic rollback, empty states, and keyboard interactions headlessly before considering a browser.
3. **Browser E2E & physical hit-testing (Playwright):**
   - **Prohibited** for testing pure logic, API contracts, form validation math, or store transitions that run faster and more reliably headlessly.
   - **Reserved strictly** for behaviors static analysis and JSDOM/Happy-DOM cannot evaluate: real viewport layout, sticky/fixed header occlusion, CSS `z-index` stacking contexts, visual overlap (`elementFromPoint` hit-testing), or full multi-service auth redirects.

---

## 2. Real Seams Over Module Mocking

- **Avoid module-level mocks (`vi.mock()`, `jest.mock()`)** that replace real collaboration between modules just to force a green test. Module substitution hides broken contracts and produces false confidence.
- **Inject doubles through explicit architectural seams:** Pass repositories, clocks, or HTTP transport adapters as function parameters or constructor arguments so tests exercise real wiring with deterministic in-memory fakes or local temp directories.
- **Verify why a test passes:** Ensure each test fails when the invariant under test is broken (red -> green).

---

## 3. Deterministic Timeouts & Zero Flake

- **Bound every test timeout:** Set explicit per-test timeouts `<= 15000ms` (e.g. `testTimeout: 15000` in Vitest/Playwright) so a stalled assertion fails fast with a clear diagnostic instead of hanging CI.
- **Non-interactive execution flags:** Always run suites with `--run` (Vitest), `--watchAll=false` (Jest), or `CI=true` so runners never block waiting for interactive watch input.
- **Never use arbitrary `sleep` / `waitForTimeout`:** Wait on observable DOM state (`await expect(locator).toBeVisible()`, `await waitFor(...)`) or explicit event promises/signals.
- **Clean up fake timers:** If a test calls `vi.useFakeTimers()` or `jest.useFakeTimers()`, restore real timers (`vi.useRealTimers()`) in `afterEach` so subsequent tests do not deadlock.

---

## 4. Zero Hanging Handles & Teardown Discipline

Hanging handles cause test runners to stall after all assertions pass (especially on Linux CI):

- **Close every server, socket, and DB handle** in `afterEach` / `afterAll` (or Node `t.after(...)`) even when assertions fail (`try/finally` or lifecycle hooks).
- **Unbind global listeners and clear intervals:** Remove `process.on(...)`, `window.addEventListener(...)`, and `clearInterval` / `clearTimeout` handles created during a test.
- **Temp directory hygiene:** Use `fs.mkdtempSync(path.join(os.tmpdir(), ...))` per test and clean up in `afterEach` / `t.after` so parallel or repeated runs never collide on shared paths.
- **Playwright `webServer` hygiene:** Configure `reuseExistingServer: !process.env.CI` with a bounded startup timeout and explicit readiness URL so orphaned server processes do not linger across runs.

---

## 5. Upgrade-Path & Migration Testing

- **Hydrate production-format fixtures first:** Before executing any local storage, client cache, or database schema migration in a test, seed the store or database using the **current production payload/schema format** (not the post-migration shape).
- **Assert lossless transformation and defaults:** Verify that existing records survive the migration without data loss, omitted fields receive valid defaults, and post-migration domain invariants hold.
- **Verify migration idempotency:** Run the migration routine a second time against the already-migrated state and assert identical output with zero errors or duplicate entries.

---

## 6. Inner-Loop Targeted Runs vs. Single Outer-Loop Gate

- **Inner loop (`doing`) - target `< 2s`:** Run only the test file(s) matching the module under active edit:
  ```bash
  npx vitest run path/to/file.test.tsx
  npx jest path/to/file.test.tsx
  node --test tests/target.test.mjs
  pytest tests/test_target.py
  ```
- **Single outer-loop gate (`review` / `ready`):** Execute the repository's master compliance runner (`npm run check:all`, `npx -y @gripm/playbook verify`, or `npx -y @gripm/playbook gate <TASK-ID>`) **once** at handoff. When that gate already executes the full suite (and coverage when configured), never chain separate preceding runs of `npm test` + `npm run test:coverage` + the gate.
- **Configure step timeouts on large suites:** When full integration suites exceed the default 120s step budget, configure `--timeout <seconds>`, `PLAYBOOK_TIMEOUT`, `.playbookrc.json` (`"timeout"`), or `package.json` `"playbook": { "timeout": <seconds> }` rather than bypassing the gate.

---

## 7. Coverage Ratchet (Anti-Erosion Thresholds)

Prevent silent coverage dilution across sprints by enforcing blocking thresholds scoped strictly to application code:

```ts
// vitest.config.ts (or jest.config.ts -> coverageThreshold.global)
coverage: {
  include: ['src/**/*.{ts,tsx}'],
  exclude: ['src/components/ui/**', '**/*.d.ts', '**/generated/**', '**/*.config.*'],
  thresholds: {
    lines: 82,
    branches: 78,
    functions: 80,
    statements: 82,
  },
}
```

- **Measure application code exclusively:** Exclude vendored UI primitives, configuration files, and auto-generated schemas/types so thresholds reflect real domain and UI behavior.
- **Anchor just below measured baseline:** Set each threshold just under the verified baseline and bump it upward as coverage grows so coverage can only hold or improve.
- **Zero silent bypasses:** Never lower `thresholds` or add application-code exclusions to pass a gate without explicit PO approval.

---

## 8. Inspect Setup First (Shared Polyfills & Wrappers)

- **Read global `setupFiles` and `test-utils` before writing a test:** Inspect `vitest.config.*` / `jest.config.*` (`setupFiles`), `src/test/setup.*`, and shared render/store helpers (`test-utils`) before creating any new test file.
- **Reuse existing globals and provider trees:** Do not re-declare `window.matchMedia`, `ResizeObserver`, `localStorage`, `scrollIntoView`, environment stubs, or manual Context Provider wrappers when shared test setup already provides them.
