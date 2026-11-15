---
name: typescript-strict
description: Strict TypeScript discipline covering tsconfig posture, runtime schema parsing at boundaries, discriminated union narrowing, and zero type evasion. Use when writing or reviewing TypeScript code, domain models, or API boundaries.
---

# TypeScript Strict

High-integrity TypeScript patterns that turn compiler checks into runtime guarantees without type evasions.

---

## 1. Compiler Posture (`tsconfig.json`)

Enable strict checking at the compiler root and keep it enabled across packages:

```json
{
  "compilerOptions": {
    "strict": true,
    "noUncheckedIndexedAccess": true,
    "noImplicitOverride": true,
    "isolatedModules": true,
    "skipLibCheck": true
  }
}
```

- **`noUncheckedIndexedAccess`:** Forces array indexing (`arr[0]`) and `Record<string, T>` lookups (`map[key]`) to return `T | undefined`, preventing silent `undefined` dereferences.
- **Never weaken `tsconfig.json`** (`strict: false`, `strictNullChecks: false`) to make legacy or generated code compile. Isolate legacy boundaries with explicit adapters instead.

---

## 2. Zero Type Evasion

The following escapes are prohibited in production and test code:

- `any` (explicit or implicit) - use `unknown` for unparsed inputs, generics for polymorphic helpers, or concrete interfaces.
- Double-cast chains (`value as unknown as Target`, `value as any as Target`) - they silence the compiler without validating shape. Fix the upstream type or validate at the boundary.
- Suppression directives (`@ts-ignore`, `@ts-nocheck`, `@ts-expect-error` without an issue reference and narrow scope).
- Unjustified non-null assertions (`value!`) - replace with explicit narrowing, early return, or an invariant helper that throws a contextual error.

```ts
// Bad: double-cast evasion
const cfg = rawConfig as unknown as AppConfig;

// Good: explicit invariant or schema parse
const cfg = AppConfigSchema.parse(rawConfig);
```

---

## 3. Runtime Schema Parsing at Boundaries

TypeScript types erase at runtime. Every external boundary (`JSON.parse`, `fetch` responses, `req.body`, `localStorage`, URL search params, environment variables, IPC messages) enters as `unknown` and must be parsed before entering domain logic.

- **Single source of truth:** Derive static types from the runtime schema (`z.infer<typeof UserSchema>`, `v.InferOutput<typeof UserSchema>`) instead of maintaining duplicate interfaces that drift.

```ts
import { z } from 'zod';

export const EnvSchema = z.object({
  DATABASE_URL: z.string().url(),
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),
});

export type Env = z.infer<typeof EnvSchema>;
```

- Use `safeParse` when returning structured user/API errors; use `parse` when invalid data violates an internal system invariant (such as boot configuration).

---

## 4. Discriminated Unions & Exhaustive Narrowing

Model mutually exclusive states as discriminated unions rather than bags of optional booleans (`isLoading?: boolean; error?: string; data?: T`):

```ts
export type AsyncState<T> =
  | { status: 'idle' }
  | { status: 'loading' }
  | { status: 'success'; data: T }
  | { status: 'error'; message: string };

export function assertNever(value: never): never {
  throw new Error(`Unhandled discriminated union member: ${JSON.stringify(value)}`);
}

export function renderStatus(state: AsyncState<string>): string {
  switch (state.status) {
    case 'idle': return 'Ready';
    case 'loading': return 'Loading';
    case 'success': return state.data;
    case 'error': return state.message;
    default: return assertNever(state);
  }
}
```

- **Type predicates (`x is Foo`)** must perform genuine runtime checks on every property they assert; never write `const isFoo = (x: unknown): x is Foo => true`.
- **Prefer `satisfies`** when validating an object literal against a contract while preserving its narrow literal keys and values.
