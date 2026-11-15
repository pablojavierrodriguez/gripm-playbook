# Stack Pack: Node API

Optional skill for backend services built with **Node.js** HTTP frameworks (Fastify, Express, NestJS, Hono, Koa). Not installed by default: these are server-side API boundary, reliability, and lifecycle recipes, not part of the core agnostic framework.

## Included Skills

| Skill | Applies When |
| :--- | :--- |
| `node-api` | Building or auditing Node.js HTTP APIs, route handlers, validation schemas, error responses, retries, or shutdown hooks. |

## Installation

```bash
node scripts/sync-playbook.mjs --stack node-api
```

## Expected Dependencies

This stack pack applies to projects using any of:

- `fastify`, `express`, `@nestjs/core`, `hono`, or `koa`
- Schema validation (`zod`, `valibot`, `@sinclair/typebox`, `class-validator`)
