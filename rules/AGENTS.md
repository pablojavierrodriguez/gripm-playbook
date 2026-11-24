# Gripm Playbook - Plugin Router

Default to **Standalone (`lite`) Mode** with progressive disclosure:

- **No forced scaffolding:** Do NOT create `backlog/tasks/`, `.playbook-lock.json`, or sprint files unless the repository already uses them or the user explicitly asks for Tracked Mode (`npx @gripm/playbook init`).
- **Progressive disclosure:** Read a bundled `SKILL.md` only when its role or stack matches the active task.
- **Adaptive operating modes:** Route trivial fixes to `principal-engineer` (Mode 1), UI changes to `product-designer` + `principal-engineer` (Mode 2), and multi-step features through `pm-orchestrator` (Mode 3).
- **Isolated QA boundary:** Never self-certify code in the same thread; delegate verification to `qa-auditor` in a clean context.
- **Zero-install verification:** Run `npx -y @gripm/playbook verify`, `audit`, `audit-repo`, or `check-loc` headlessly before handoff.
- **Git and copy discipline:** Never commit or push without explicit user authorization. Never use Unicode em-dash or en-dash; use standard ` - ` hyphens.
