# Opportunity Solution Tree & JTBD Discovery Guide (On-Demand)

Use this guide during product discovery (`/discover`) or Mode 3 initiatives when user needs, problem framing, or solution direction need evidence before locking a PRD or Gate R1 acceptance criteria.

---

## 1. Jobs-to-be-Done (JTBD) Framing

Capture what the user is trying to accomplish independent of any specific UI widget or feature:

```text
When [triggering situation or context],
I want to [motivation / action / progress sought],
so I can [measurable functional, emotional, or social outcome].
```

Examine three dimensions for each primary job:

- **Functional Job:** The concrete task or workflow to complete accurately and quickly.
- **Emotional / Confidence Job:** Reducing anxiety, uncertainty, or fear of irreversible mistakes.
- **Switching Friction:** What keeps the user stuck on spreadsheets, manual steps, or a competitor today?

---

## 2. Opportunity Solution Tree (OST)

Keep discovery structured top-down so solutions stay anchored to real user opportunities:

```text
[Desired Outcome] (measurable product or user metric)
 ├── [Opportunity 1: concrete user pain or unmet need]
 │    ├── [Solution 1A] -> [Fastest Assumption Test]
 │    └── [Solution 1B] -> [Fastest Assumption Test]
 └── [Opportunity 2: adjacent friction or edge need]
      ├── [Solution 2A] -> [Fastest Assumption Test]
      └── [Solution 2B] -> [Fastest Assumption Test]
```

Rules for a clean tree:

- **Opportunities are user problems, not disguised features.** ("Users cannot tell if a sync failed silently" is an opportunity; "Add a toast banner" is a solution.)
- **Generate at least 2 candidate solutions per top opportunity.** Single-option trees hide premature lock-in.
- **Falsify riskiest assumptions first.** Identify what must be true (desirability, usability, feasibility, data availability) and test the cheapest way before full implementation.

---

## 3. Evidence Gathering & Quality Hierarchy

Combine internal signals with external benchmarks (`>= 3` comparable products):

| Evidence Tier | Examples | Weight in Decision |
| :--- | :--- | :--- |
| **1. Observed Behavior** | Support logs, error telemetry, session traces, codebase reality | **Highest** - proves actual frequency and impact |
| **2. Direct User Quotes** | Interviews, issue reports, verbatim workflow complaints | **High** - clarifies intent and mental model |
| **3. Benchmark Patterns** | How 3+ domain leaders solve the exact interaction or edge case | **Medium** - bounds UX expectations and avoids known traps |
| **4. Team Hypothesis** | Internal intuition or unvalidated assumption | **Lowest** - must be marked explicitly as an assumption for Gate R1 |

---

## 4. Comparative Takeaways for Gate R1 Hand-off

Close discovery with an actionable table ready for `pm-orchestrator` (Lean PRD and Gate R1 refinement):

| Top Opportunity | Supporting Evidence | Benchmark Pattern (>= 3 refs) | Recommended Vertical Slice | Rejected Alternative & Why |
| :--- | :--- | :--- | :--- | :--- |
| `<Pain / need>` | `<Source + tier>` | `<Reusable pattern, not brand hype>` | `<Bounded In-Scope slice>` | `<Why simpler or safer option wins>` |

### Discovery Exit Checklist

- [ ] Desired outcome is tied to a measurable user or product metric.
- [ ] Top opportunities are framed from user perspective, distinct from implementation solutions.
- [ ] At least 3 comparable benchmarks are cited with concrete links and edge-case takeaways.
- [ ] Unverified hypotheses are flagged explicitly so Gate R1 resolves them before `doing`.
