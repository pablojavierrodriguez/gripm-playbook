# Architecture Decision Record (ADR) Template (On-Demand)

Create an ADR when introducing a new subsystem, changing persistence or API contracts, selecting a cross-cutting library/pattern, or reversing a prior architectural constraint.

---

## ADR-NNN: `<Imperative Decision Title>`

- **Date:** `YYYY-MM-DD`
- **Status:** `Proposed` | `Accepted` | `Deprecated` | `Superseded by ADR-XXX`
- **Owners:** `<Author / Reviewers>`
- **Related Work:** `<TASK-ID, PRD, or PR link>`

---

## 1. Context & Forces

Describe the technical problem, product constraints, and environmental forces driving this decision right now. State facts and constraints without jumping straight to the preferred solution.

- **Current State:** `<How the system works today>`
- **Constraints:** `<Latency, offline support, security boundary, bundle size, team familiarity>`

---

## 2. Decision Drivers

List the top 3 to 5 criteria used to evaluate candidate architectures:

1. **Modularity & Blast Radius:** Keeps modules cleanly separated and strictly under 1000 LOC.
2. **Reversibility:** Cost of changing course if assumptions prove wrong.
3. **Operational Simplicity:** Minimal moving parts and zero unnecessary dependencies.
4. **Domain Integrity:** Explicit invariants and clear ownership of state.

---

## 3. Considered Options

Compare at least 2 viable options (including the minimal / status-quo option when applicable):

| Option | Summary | Pros | Cons | Migration / Maintenance Cost |
| :--- | :--- | :--- | :--- | :--- |
| **Option A** | `<Minimal / incremental approach>` | `<Low diff, fast>` | `<Scaling or coupling limit>` | `<Low>` |
| **Option B** | `<Chosen structured boundary>` | `<Clean contracts, testable>` | `<Upfront interface design>` | `<Medium>` |
| **Option C** | `<Heavy or external alternative>` | `<Feature-complete>` | `<Lock-in or complexity>` | `<High>` |

---

## 4. Decision

State the chosen option clearly in active voice, defining exact module boundaries, layer ownership (Presentation, Domain, Infrastructure, State), and public contracts.

- **Chosen Option:** `<Option B - ...>`
- **Module Boundaries & Public API:** `<Files/modules created or modified and their single responsibilities>`

---

## 5. Domain Invariants & Security Boundaries

Declare invariants that must hold across all callers before implementation starts:

- `Invariant:` `<Rule in one crisp sentence, e.g., Every state mutation validates authorization at the service/data boundary.>`
- `Invariant:` `<Failure mode guarantee, e.g., Retrying an idempotent command produces the same persisted state without duplicates.>`

---

## 6. Consequences & Verification

- **Positive Outcomes:** `<What becomes simpler, safer, or faster>`
- **Accepted Trade-Offs:** `<Technical debt or constraints accepted intentionally>`
- **Rollback / Exit Strategy:** `<How to revert or migrate away if needed>`
- **Verification Plan:** `<Unit/integration tests, type checks, static audit rules, or benchmarks proving the decision>`
