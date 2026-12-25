# Gripm Playbook - Roadmap & Strategic Direction

> **Status (2026-12-25):** `@gripm/playbook` **v3.2.0** is live on npm (`PLAY-111`..`PLAY-117`). Upcoming **v3.3.0** (`PLAY-118`, `PLAY-119`) is QA-certified `ready` on `dev`.
>
> **North Star:** Deterministic control for AI-assisted engineering - **Order, Tracking, Gates, Control** - with zero unnecessary bureaucracy.

---

## 1. Core Philosophy & Boundary

`@gripm/playbook` exists to make AI coding agents follow verifiable engineering standards instead of gaming tests or generating unreviewed slop:

1. **Minimalist Deterministic Default:** `npx @gripm/playbook init` installs one lean default (minimal `AGENTS.md` < 80 LOC, mechanical gate scripts, detected IDE adapter, and auto-detected stack packs) with zero backlog or role ceremony unless requested.
2. **Explicit Opt-In Modules:** Teams add structure only when needed via direct flags: `--board` (tracked `backlog/tasks/` + `gate-qa`), `--sprints` (timebox templates), `--roles` (7 core role skills + 6 slash commands), and `--ci` (`.github/workflows/gripm-audit.yml`). Legacy `--tier` flags remain silently accepted for backwards compatibility.
3. **Mechanical Verification Over Prose:** Rules are enforced by exit codes (`verify`, `gate`, `audit`, `audit-repo`, `check-loc`, `SLOP-001`..`SLOP-005`), backed by `playbook explain <CODE>` and SARIF 2.1.0 CI output.
4. **Clean Ecosystem Boundary:** `@gripm/playbook` owns deterministic governance, static auditors, and portable role/stack skills. `@gripm/board` owns the local-first visual cockpit, Markdown/JSON backlog engine, release archiving, and `gripm-mcp` server. Neither tool requires the other.

---

## 2. Delivered Milestones

| Release | Scope | Highlights |
| :--- | :--- | :--- |
| **v3.0.0** | `PLAY-062`, `PLAY-074`..`PLAY-106` | Root `skills/` layout (`skills.sh`), Standalone Mode, 8 Stack Packs, 7 harness adapters, 6 slash commands, Antigravity & Claude Code plugins, zero-install `npx -y @gripm/playbook` CLI. |
| **v3.1.x** | `PLAY-107`..`PLAY-110` | GitHub Action (`pablojavierrodriguez/gripm-playbook@v3`), SARIF 2.1.0 upload, `audit-repo` health score, `explain` catalog. |
| **v3.2.0** | `PLAY-111`..`PLAY-117` | Baseline ratchet in `audit-ux`, pure Kanban templates, maintenance lane without micro-tickets, portable lockfile refs (no absolute local paths), CI template hygiene, `release:audit` hardening. |
| **v3.3.0 (ready)** | `PLAY-118`, `PLAY-119` | Single minimalist deterministic `init` default + 4 direct opt-ins (`--board`, `--sprints`, `--roles`, `--ci`), and mechanical test-integrity anti-gaming checks (`SLOP-004` skipped/focused tests, `SLOP-005` net assertion removal). |

---

## 3. Companion `@gripm/board` Direction

The companion `@gripm/board` repository focuses on the same minimalist, deterministic control principles:
- Canonical `.gripm/config.json` schema with pure Kanban defaults and backwards-compatible normalization (`DEV-423`).
- Automatic release archiving (`backlog/archive/vX.Y.Z/`) with on-demand History loading and cross-zone ID integrity (`DEV-422`).
- Pruning duplicative features: persistent agent memory (`DEV-371`, `DEV-372`) was moved to `ideas` because `DOMAIN.md`, `.agents/rules/`, `docs/adr/`, and `gripm_get_product_context` already cover living project context cleanly without parallel state.

---

## 4. Architecture Decision Records

Key strategic shifts are recorded in [`docs/adr/`](./adr/README.md):
- [ADR-001](./adr/ADR-001-antigravity-plugin-agent-schema-and-boundaries.md) - Antigravity plugin agent schema and boundaries.
- [ADR-002](./adr/ADR-002-portable-skills-mirror-and-zero-install-cli-contract.md) - Portable skills mirror and zero-install CLI contract.
- [ADR-003](./adr/ADR-003-minimalist-deterministic-default-and-anti-gaming.md) - Minimalist deterministic `init` default, direct opt-in flags, and test-integrity anti-gaming gates.
