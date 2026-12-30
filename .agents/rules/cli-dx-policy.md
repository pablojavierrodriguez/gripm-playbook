# CLI, Gate & Opt-In DX Policy

Governs every future CLI command, deterministic gate, opt-in module, hook, and CI template in `@gripm/playbook`. This is a repository-local contributor rule (not synced into consumer repositories).

---

## 1. Single Mental Model & Zero Dotfile Proliferation

- Extend an existing command before adding a new top-level command (for example, `playbook audit --url <url>` instead of a separate top-level audit command).
- Extend an existing domain config file before creating a new dotfile (for example, a `"runtime"` section inside `.uxaudit.json` instead of `.uxruntime.json`).
- Keep legacy command and flag aliases working for backwards compatibility, but do not duplicate sibling entries in `--help` or onboarding docs.

## 2. Zero-Config Universal Core & Zero-False-Positive Budget

- Every default core gate must deliver clear signal out of the box with zero configuration across stacks.
- Opinionated, layout-specific, or domain-specific checks are strictly opt-in via explicit project configuration (or advisory `INFO`), never blocking by default - even under `--strict`.
- No blocking core rule ships without explicit negative (false-positive) tests covering realistic legitimate patterns that must not trigger it.

## 3. Opt-In N-1 Upgrade Safety & Clean Stdin Exit

- `playbook sync` must never inject files belonging to an opt-in module (`--board`, `--sprints`, `--roles`, `--ci`) into a repository that did not opt into that module.
- Every new opt-in module requires an automated N-1 upgrade test verifying non-intrusion on existing default repos.
- Every interactive CLI prompt must pause/unref `process.stdin` on completion so the process exits cleanly (`< 3s`) without hanging.

## 4. Real-Environment Contract for Hooks & CI

- Every hook (`hooks install`) and CI workflow template (`templates/ci-*.yml`) must be verified against three real-world conditions:
  1. **Shallow clones / missing upstream** (`fetch-depth: 1`, fresh branches without `@{upstream}`).
  2. **Docs-only or zero-test diffs** (never silently pass as verified, never cancel required PR checks).
  3. **Consecutive invocations** (idempotent installs and anti-loop guards such as `stop_hook_active`).

## 5. Human-First Output, Consistent Flags & 1-Line Actionable Errors

- Human terminal output must be plain and jargon-free so a developer understands what failed in 5 seconds without needing an AI agent to translate internal terminology.
- Support consistent flags across every audit/check/gate command: `--json` (and `--format json` / `--format=json`), `--strict`, `--ratchet`, and `--update-baseline` where applicable.
- Every blocking failure (exit code `1`) must print a concrete 1-line remediation command or hint directly in the terminal output.
