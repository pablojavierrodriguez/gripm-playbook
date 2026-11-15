---
name: node-api
description: Node.js backend API standards for Fastify, Express, NestJS, and Hono covering boundary schema validation, idempotency keys, typed RFC 7807 error contracts, and graceful shutdown. Use when designing or reviewing HTTP endpoints and backend services.
---

# Node API

Production reliability patterns for Node.js HTTP services across Fastify, Express, NestJS, and Hono.

---

## 1. Request & Response Schema Validation

- **Validate every external input at the route boundary:** `params`, `query`, `headers`, and `body` must be parsed through an explicit schema (`zod`, `valibot`, `@sinclair/typebox`, or framework-native DTO pipe) before reaching domain services.
- **Reject unknown fields when appropriate:** Strip or forbid unexpected properties on mutation payloads to prevent mass-assignment vulnerabilities (e.g., passing `role: "admin"` or `tenantId` in a profile update).
- **Shape response DTOs explicitly:** Never serialize raw ORM/database records directly to `res.json()` / `c.json()`. Map through a response schema or explicit projection so internal columns (`passwordHash`, internal flags) cannot leak.
- **Keep handlers thin:** Controllers/routes decode HTTP inputs, invoke an application use-case, and map the result or domain error to HTTP status codes. Zero business logic or raw SQL inside route callbacks.

---

## 2. Typed Error Contracts (RFC 7807)

Centralize error translation into a single error handler middleware/hook instead of ad hoc `try/catch` blocks returning inconsistent JSON shapes.

Use a deterministic Problem Details contract (`application/problem+json`, RFC 7807 / RFC 9457):

```ts
export interface ProblemDetails {
  type: string;
  title: string;
  status: number;
  detail?: string;
  instance?: string;
  errors?: Array<{ field: string; message: string }>;
}
```

- **Map domain errors explicitly:** `ValidationError -> 400/422`, `UnauthorizedError -> 401`, `ForbiddenError -> 403`, `NotFoundError -> 404`, `ConflictError -> 409`, `RateLimitError -> 429`.
- **Never leak internals on 5xx:** Log full stack traces and correlation/request IDs on the server; return a safe generic `500` Problem Details payload to the client.
- **Consistent request ID propagation:** Attach `x-request-id` (or `req.id`) to structured logs and error responses so support traces resolve without guesswork.

---

## 3. Idempotency Keys & Safe Retries

- **Protect non-idempotent mutations (`POST` payments, orders, webhooks):** Accept an `Idempotency-Key` header, store `(key, requestHash, responseStatus, responseBody)` atomically with a TTL, and:
  - Return the stored response when the same key and payload hash arrive again.
  - Return `409 Conflict` or `422` if the same key is reused with a different payload hash.
  - Return `409` (or lock/wait) if an identical key is still in flight.
- **Bound outbound HTTP calls and retries:** Every outbound `fetch`/HTTP client call must declare an explicit `AbortSignal.timeout(ms)`. Only retry transient failures (`429`, `502`, `503`, `504`, network reset) on idempotent operations or requests carrying an idempotency key, using bounded exponential backoff with jitter (`<= 3` retries).

---

## 4. Graceful Shutdown & Resource Hygiene

Servers must drain active requests and release connections cleanly on `SIGTERM` and `SIGINT`:

1. **Stop accepting new connections** (`server.close()` / `app.close()`).
2. **Wait for in-flight requests** up to a bounded shutdown deadline (e.g. `10_000ms`), then force-exit cleanly.
3. **Close pools and background clients** (PostgreSQL/Redis pools, queue workers, `setInterval` timers) before exiting so tests and container restarts never hang on open handles.
4. **Health endpoints:** Expose `/health/live` (process responsiveness, zero external I/O) separately from `/health/ready` (verifies critical DB/cache dependencies with short timeouts).
