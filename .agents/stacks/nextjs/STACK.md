# Stack Pack: Next.js

Optional skill for projects using **Next.js (App Router)**. Not installed by default: these are framework-specific architecture and rendering recipes, not part of the core agnostic framework.

## Included Skills

| Skill | Applies When |
| :--- | :--- |
| `nextjs-app-router` | Designing or modifying Next.js App Router routes, Server/Client boundaries, caching, or bundle layout. |

## Installation

```bash
node scripts/sync-playbook.mjs --stack nextjs
```

## Expected Dependencies

This stack pack assumes your project uses:

- `next` (App Router, `app/` directory)
- `react` and `react-dom`

> If your project only uses the legacy `pages/` router, treat caching and RSC boundary sections as advisory and define Pages Router rules in `.agents/rules/` if needed.
