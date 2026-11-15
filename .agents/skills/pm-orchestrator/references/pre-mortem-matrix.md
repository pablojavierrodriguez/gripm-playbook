# Pre-Mortem Risk Analysis Matrix (On-Demand)

Run this exercise before locking Gate R1 on high-blast-radius features, schema migrations, authorization changes, billing/stateful workflows, or external integrations.

---

## 1. Pre-Mortem Framing

> **Prompt:** Assume this initiative shipped to production and caused a severe incident or product failure 30 days later. Working backward, list every plausible technical, product, UX, or operational reason it failed.

- **Initiative / Task:** `<Title or TASK-ID>`
- **Blast Radius:** `<Affected modules, tables, endpoints, or user flows>`
- **Reversibility:** `Easily reversible` | `Requires migration rollback` | `Irreversible external side effect`

---

## 2. Failure Mode & Risk Matrix

Score **Probability (P)** and **Impact (I)** from `1` (very low) to `5` (critical). Compute **Risk = P x I** (`1 - 25`).

| ID | Failure Mode | Category | P (1-5) | I (1-5) | Score (P x I) | Early Warning Signal | Preventive Mitigation | Fallback / Rollback |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **RM-1** | `<What breaks and why>` | `Product / Arch / UX / Sec / Ops` | `3` | `5` | `15` | `<Metric, log, or test signal>` | `<Design or guard before build>` | `<Degradation or revert plan>` |
| **RM-2** | `<Example: Empty server list falls back to stale cache>` | `Architecture` | `2` | `5` | `10` | `<Deleted entities reappear>` | `<Treat [] as authoritative server truth>` | `<Clear local cache + resync>` |

---

## 3. Severity Thresholds & Gate Actions

| Score Range | Severity | Required Action Before Moving to `doing` |
| :--- | :--- | :--- |
| **15 - 25** | **Critical** | **Gate R1 Blocker.** Must either eliminate the failure mode via architecture/ADR or add an explicit preventive safeguard and rollback plan. |
| **8 - 14** | **Elevated** | Convert the preventive mitigation into a mandatory Acceptance Criterion and automated test. |
| **1 - 7** | **Low** | Record residual risk and monitor after release. |

---

## 4. High-Frequency Failure Checklist

Scan these recurring failure categories before finalizing the matrix:

- **Wrong Premise:** Solution solves a guessed requirement that contradicts actual user intent.
- **God-File / Coupling:** Changes pile logic into a monolithic file (>= 1000 LOC) instead of decoupled boundaries.
- **Authorization Gap:** Permission check enforced in UI only and omitted at the backend or data layer.
- **Cache / Empty-State Bug:** Empty array (`[]`) or `0` count treated as falsy or error, resurrecting stale state or triggering false alarms.
- **Partial Failure / Concurrency:** Double-submit, non-idempotent retry, or broken state after mid-flight error.
- **Migration Lock / Data Loss:** Non-idempotent migration, missing default on `NOT NULL`, or missing index on queried path.
