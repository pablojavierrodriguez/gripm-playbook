# Lean PRD Template (On-Demand)

Use this template for Mode 3 initiatives, new user workflows, or ambiguous product proposals before closing Gate R1. Skip it for Mode 1 surgical bugfixes and small tweaks.

---

## Metadata

- **Title:** `<Short, outcome-oriented title>`
- **Status:** `draft` (pre-R1) | `doing` | `ready` | `done`
- **Owner / PO:** `<Name or role>`
- **Operating Mode:** `Mode 2` | `Mode 3`
- **Related Artifacts:** `<TASK-ID, Opportunity Tree, ADR, or Pre-Mortem link>`

---

## 1. Problem Framing & User Perspective

- **Problem Statement:** Describe the user pain or friction in plain language (never implementation internals).
- **Target User / Segment:** Who experiences this problem and in what workflow context?
- **Current Workaround & Cost:** How do users solve this today, and why does that workaround fail?
- **Primary Job-to-be-Done (JTBD):** `When [situation], I want to [action], so I can [outcome].`

---

## 2. Success Metrics & KPIs

| Metric Type | Metric Name | Baseline | Target | Measurement Method |
| :--- | :--- | :--- | :--- | :--- |
| **Primary Outcome** | `<Adoption, completion rate, time saved>` | `<Current>` | `<Goal>` | `<Event, query, or test>` |
| **Guardrail** | `<Latency, error rate, support volume>` | `<Current>` | `<Must not regress>` | `<Telemetry or benchmark>` |

---

## 3. Bounded Scope & Non-Goals

### In-Scope (Vertical Slices)

- Slice 1: `<Smallest end-to-end deliverable value>`
- Slice 2: `<Next independent slice>`

### Explicit Non-Goals (Out-of-Scope)

- `<Explicitly excluded capability or edge flow and why it is deferred>`
- `<Platform, role, or integration intentionally omitted from this iteration>`

---

## 4. Core Flow, States & Resolved Trade-Offs

- **Happy Path:** Concise numbered steps from entry point to confirmation.
- **Mandatory UI & System States:**
  - `idle` / initial state
  - `loading` (skeleton or pending feedback)
  - `empty` (0 records: calm neutral guidance, never treated as an error)
  - `error` / fallback (actionable recovery path without losing user input)
  - `partial` / `offline` (when applicable)
- **Resolved Ambiguities (Gate R1 Decisions):**
  - Decision 1: `<Trade-off chosen and rejected alternative>`
  - Edge Case 1: `<Boundary condition and expected behavior>`

---

## 5. Measurable Acceptance Criteria

Write testable assertions verifiable by unit/integration tests, CLI checks, or explicit inspection:

- [ ] #1 `<Observable user or system behavior with concrete pass condition>`
- [ ] #2 `<Edge case or failure fallback behavior>`
- [ ] #3 `<Security, authorization, or zero-state invariant>`

---

## 6. Dependencies, Risks & Architecture Links

- **Dependencies:** `<Upstream tasks, external APIs, or data migrations>`
- **Architecture & Modularity:** `<Link to ADR if introducing a new subsystem or contract; confirm < 1000 LOC module boundaries>`
- **Risk Check:** `<Link to Pre-Mortem Matrix if high blast radius or irreversible data change>`
