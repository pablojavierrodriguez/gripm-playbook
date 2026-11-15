# Stack Pack: TypeScript Strict

Optional skill for projects using **TypeScript** with strict compiler settings. Not installed by default: these are language-level type safety and boundary validation recipes, not part of the core agnostic framework.

## Included Skills

| Skill | Applies When |
| :--- | :--- |
| `typescript-strict` | Configuring `tsconfig.json`, typing domain models, parsing external payloads, or eliminating unsafe casts. |

## Installation

```bash
node scripts/sync-playbook.mjs --stack typescript-strict
```

## Expected Dependencies

This stack pack assumes your project uses:

- `typescript` (`tsconfig.json` with `"strict": true`)
- Optional runtime validation library (`zod`, `valibot`, or `arktype`) for boundary parsing
