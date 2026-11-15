---
name: nextjs-app-router
description: Next.js App Router patterns for React Server Components, client boundaries, parallel data fetching, caching/revalidation, and bundle hygiene. Use when authoring or reviewing Next.js routes, layouts, server actions, or client components.
---

# Next.js App Router

Standard architecture and performance guardrails for Next.js App Router applications.

---

## 1. Server vs. Client Boundaries

- **Server Components by default:** Every file in `app/` (`page.tsx`, `layout.tsx`, `loading.tsx`, `error.tsx`) is a React Server Component unless `'use client'` is declared at the top.
- **Push `'use client'` to the leaves:** Only add `'use client'` to the smallest interactive component that actually needs hooks (`useState`, `useEffect`), browser APIs, or DOM event handlers. Never wrap an entire page or layout in `'use client'` just to render one interactive button.
- **Keep server secrets server-only:** Import `server-only` in database clients, auth helpers, and secret-reading modules so accidental client imports fail at build time instead of leaking credentials.
- **Serializable props across the boundary:** Props passed from a Server Component to a Client Component must be JSON-serializable (no class instances, functions except Server Actions, `Date` ambiguity without formatting, or raw DB client objects).
- **Composition over conversion:** Pass Server Components as `children` or named slots into Client wrappers (e.g., modal shells or theme providers) rather than converting the inner tree to `'use client'`.

---

## 2. Avoiding Waterfalls & Parallel Data Fetching

- **Never chain independent `await` calls in Server Components:** Sequential `await` statements block rendering for the sum of all latencies.

```tsx
// Bad: sequential waterfall
const user = await getUser(id);
const projects = await getProjects(id);

// Good: parallel fetch
const [user, projects] = await Promise.all([getUser(id), getProjects(id)]);
```

- **Stream slow subtrees with `<Suspense>`:** Wrap independent slow data sections in `<Suspense fallback={<Skeleton />}>` so fast shell chrome and primary data stream immediately without waiting on secondary queries.
- **Deduplicate per-request reads:** Wrap shared server data loaders in React `cache()` so `generateMetadata`, `layout.tsx`, and `page.tsx` share a single fetch within the same request pass.
- **Server Actions for mutations, not reads:** Use Server Actions (`'use server'`) strictly for state-mutating operations (`POST`-like semantics). Validate every Server Action input with a runtime schema and verify session authorization inside the action itself - never trust client-supplied `userId` or role flags.

---

## 3. Caching, Dynamic Rendering & Revalidation

- **Know the version default:** In Next.js 15+, `fetch` requests, GET Route Handlers, and Client Router Cache are uncached (`no-store`) by default unless explicitly opted in. Do not assume implicit caching across versions; declare cache posture explicitly when caching is intended.
- **Isolate dynamic APIs:** Calling `cookies()`, `headers()`, `connection()`, or reading `searchParams` opts the route segment into dynamic rendering. Push dynamic reads into small leaf Server Components wrapped in `<Suspense>` when the outer shell can remain static or PPR-cached.
- **Tag-based invalidation over broad purges:** Prefer `revalidateTag('entity-id')` after mutations when fine-grained cache invalidation is needed; use `revalidatePath('/route')` only when the entire route payload changes.
- **Never cache user-specific private data in shared caches:** Any response scoped to an authenticated session must stay uncached in shared caches or be strictly keyed per user/tenant with authorization checked before returning.

---

## 4. Bundle Hygiene & Assets

- **Avoid heavy barrel imports:** Import specific subpaths or configure `optimizePackageImports` in `next.config.*` for icon and utility libraries so unused modules are not pulled into client chunks.
- **Lazy-load heavy client-only widgets:** Use `next/dynamic` with `{ ssr: false }` (only when browser globals are required) or standard dynamic imports for rich editors, charts, and rarely opened modals.
- **Use platform primitives:** Prefer `next/image` (with explicit `width`/`height` or `fill` + `sizes` to prevent CLS) and `next/font` (self-hosted, zero layout shift) over raw `<img>` tags or blocking external font stylesheets.
- **Route conventions:** Provide `error.tsx` (`'use client'`), `loading.tsx`, and `not-found.tsx` (using `notFound()`) so missing records return proper 404 semantics rather than generic 500 errors.
