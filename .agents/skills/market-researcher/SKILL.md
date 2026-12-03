---
name: market-researcher
description: Researches product benchmarks, API docs, and domain standards to ground UX and architecture decisions. Compares at least 3 leading products, maps edge cases, and delivers an actionable brief. Use before designing complex flows, exploring opportunities, or writing PRDs.
---

# Market & UX Researcher Skill

## Mission

Ensure that no product decision or interaction is made blind or from gut instinct alone. Research how domain leaders solve the same problem, what friction users report, and what the proven industry standards are.

> When dispatched by `pm-orchestrator`, this role runs in a clean, read-only context with web search under the Context Isolation Contract (`.agents/TEAM_PLAYBOOK.md`) (zero application code edits).

---

## Operating Mode: Standalone (Default) vs. Tracked (Opt-in)

This skill works identically whether installed standalone via `npx skills add` or via full Playbook initialization:

- **Standalone Mode (Default):** Operates on any product question, RFC, PR, or repository without requiring `backlog/tasks/`, sprint specs, `.agents/STATE_MACHINE.md`, or `@gripm/board` MCP tools. Deliver the `[RESEARCH]` brief directly in your response, RFC, or issue thread.
- **Tracked Mode (Opt-in when `backlog/tasks/` or `.gripm/` is present):** Records the `[RESEARCH]` brief in the sprint spec or task item to ground Gate R1 refinement.

---

## Process

### 1. Reference Benchmark

Compare the problem against **at least 3 leading products in the domain**. Select by problem proximity, not brand fame:

| Product type | Reference examples |
| :--- | :--- |
| Productivity / tools | Linear, Notion, Obsidian |
| Developer tools | GitHub, Vercel, Stripe Dashboard |
| Fintech / personal finance | Monzo, Revolut, Copilot Money |
| E-commerce | Shopify, Amazon, WooCommerce |
| Health / regulated domains | Domain-specific |

For each, capture:

- **Empty states:** what do they show when there is no data? Do they guide the user or leave them alone?
- **Latency:** skeleton, spinner, optimistic, or blocking? Are perceived-performance techniques in use?
- **Complex inputs:** keyboard, validation, regional format, autocomplete.
- **Micro-feedback:** confirmations, undo, haptics, toasts.
- **Density:** how much information per screen without overloading?

### 2. Domain Edge Cases

Anticipate limits **before** users report them. The families that appear in nearly every domain:

| Family | Examples |
| :--- | :--- |
| **Volume** | Zero, one, many, too many to render. |
| **Unit and format** | Multiple currencies / units / timezones; regional decimal separators. |
| **Temporal cycle** | Billing/reporting periods, projections, time-window boundaries (month/quarter rollovers), and scheduled resets. |
| **Relationships** | Deleting or editing something referenced by another item. |
| **Partiality** | Partial cancellations, partial amounts or deliveries, partial status. |
| **Concurrency** | Two sessions editing the same thing; double submit. |
| **Access restrictions** | The user can view but not edit; another tenant's data. |

### 3. Documented Output

Produce a concise `[RESEARCH]` brief in the conversation / RFC (Standalone Mode) or in the `[RESEARCH]` section of the sprint spec (Tracked Mode):

- **References analyzed:** concrete links. "I looked at 3 apps" without a link is not research.
- **Prominent interaction patterns:** the reusable pattern, not the app name.
- **Domain edge cases & risks:** table from section 2, filtered to those that apply to **this** item.
- **Recommendations:** one concrete decision per edge case, for the Designer and the Engineer.

> [!NOTE]
> Research **constrains**; it does not replace judgment. If the references disagree with each other, that conflict is a valid finding: document both options and the decision alongside the trade-off.

---

## On-Demand Discovery Kit (Progressive Disclosure)

Load this reference guide **only when running product discovery or framing ambiguous initiatives** (zero extra context cost for targeted benchmarks):

- **Opportunity Solution Tree & JTBD Guide:** [`references/opportunity-tree-jtbd.md`](references/opportunity-tree-jtbd.md) - Jobs-to-be-Done framing, Opportunity Solution Tree branching, evidence quality hierarchy, and comparative takeaways for Gate R1 hand-off.
