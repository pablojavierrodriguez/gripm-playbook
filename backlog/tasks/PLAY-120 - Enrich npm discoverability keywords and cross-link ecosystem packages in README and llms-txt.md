---
id: PLAY-120
title: Enrich npm discoverability keywords and cross-link ecosystem packages in README and llms.txt
status: done
releasedAt: "v3.3.0"
type: feature
priority: medium
labels:
  - seo
  - discoverability
  - docs
created_date: '2026-12-25'
updated_date: '2026-12-26'
---

## Description
<!-- SECTION:DESCRIPTION:BEGIN -->
Implement Phase 1 of the Gripm ecosystem web discoverability plan in `@gripm/playbook`: expand `package.json` keywords for npm search indexing (`gripm`, `gripm-playbook`, `mcp`, `agents-md`, `quality-gate`, `code-review`, `ai-agents`, `verification`, `software-engineering`) and add explicit absolute ecosystem cross-links to `@gripm/board` (`npmjs.com`, GitHub, and `https://gripm.vercel.app/`) in `README.md` and `llms.txt`.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 `package.json` `keywords` includes `gripm`, `gripm-playbook`, `mcp`, `agents-md`, `quality-gate`, `code-review`, `ai-agents`, `verification`, and `software-engineering`.
- [x] #2 `README.md` cross-links `@gripm/board` on GitHub, `https://www.npmjs.com/package/@gripm/board`, and `https://gripm.vercel.app/`.
- [x] #3 `llms.txt` includes an `Ecosystem Links` section with absolute URLs to `@gripm/playbook` on npm, `@gripm/board` on GitHub and npm, and `https://gripm.vercel.app/`, while keeping all local links valid.
- [x] #4 `npm run check:all` passes with 0 failures and 0 em/en-dashes.
<!-- AC:END -->
