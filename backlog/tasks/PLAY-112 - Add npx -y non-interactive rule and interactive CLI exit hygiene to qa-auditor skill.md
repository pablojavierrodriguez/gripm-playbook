---
id: PLAY-112
title: "Add npx -y non-interactive rule and interactive CLI exit hygiene to qa-auditor skill"
status: done
releasedAt: "v3.2.0"
claimed_by: "antigravity:0edb4890-3232-4bd3-ab9e-1c64c2bddd5e"
created_date: '2026-12-24'
updated_date: '2026-12-25'
labels:
  - "qa-auditor"
  - "skill"
  - "anti-hanging"
dependencies: []
priority: high
type: enhancement
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Post-mortem of `@gripm/playbook` `v3.1.0` (`PLAY-109`, CLI hung on unclosed `stdin`) and `@gripm/board` `v1.14.0` (`deploy-prod.js` hung on bare `npx vercel` waiting for `Ok to proceed? (y)`) showed two missing mechanical guardrails in `qa-auditor/SKILL.md` Anti-Hanging Guardrails.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria

<!-- AC:BEGIN -->
- [x] #1 `qa-auditor/SKILL.md` Anti-Hanging Guardrails mandates `npx -y <pkg>` inside repo scripts, hooks, and CI workflows.
- [x] #2 `qa-auditor/SKILL.md` Anti-Hanging Guardrails mandates headless exit tests (`code 0` in `< 3s` after input/EOF) for interactive CLI flows.
<!-- AC:END -->
