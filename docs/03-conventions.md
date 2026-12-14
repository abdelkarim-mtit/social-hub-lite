# 03 — Code conventions

## Language

- **Code, identifiers, and comments: English.**
- Documentation (`docs/`, `PLAN.md`): English; technical terms in English.
- User-visible text (UI): universal English as the base, fully internationalized
  via i18next (en/de/es/it/pt/ro/ru/tr/ar; `en` is the fallback). Never hardcode
  user-facing strings — add them to the locale files and resolve with `t()`.

## TypeScript

- `strict: true`. `any` is forbidden without a `// reason: ...` comment justifying it.
- Prefer derived types (Prisma types, `z.infer`) over retyping shapes.
- DTOs and enums shared web↔api live in `packages/shared-types`.
- Input validation with **Zod** (`packages/validation`), both in forms (web)
  and at API boundaries (NestJS pipes).

## Names

- Files: `kebab-case.ts`. React components: `PascalCase.tsx`.
- Components: `PascalCase`. Functions/variables: `camelCase`. Constants: `UPPER_SNAKE`.
- Prisma tables/columns: `snake_case` via `@map`; models `PascalCase`.
- Booleans: `is/has/can/should` prefix.
- No obscure abbreviations; `clientAccount`, not `cliAcc`.

## NestJS structure (api)

- One module per domain: `module` + `controller` + `service` + `repository` +
  `dto/` + `*.spec.ts`.
- Thin controllers: HTTP only; logic in the service.
- Data access via repository/Prisma, never raw Prisma in the controller.
- Guards for auth and authorization (see [`04-security.md`](./04-security.md)).

## React structure (web)

- `features/<feature>/` groups the components, hooks, and calls for that feature.
- Server state: **TanStack Query** (never `useEffect` + manual fetch).
- Local UI state: `useState`/`useReducer`. Minimal global state (client
  selector, theme) in a lightweight context or small store.
- Forms: **React Hook Form + Zod**.
- Pure presentation components; logic in hooks (`useX`).
- Follow [`07-ui-guidelines.md`](./07-ui-guidelines.md) for anything visual.

## Errors

- The API returns a structured error: `{ error: { code, message, details? } }` with
  the correct HTTP status. Never leak a stack/secret to the client.
- Stable error codes (e.g. `AUTH_INVALID_CREDENTIALS`, `FORBIDDEN_CLIENT_SCOPE`,
  `PLATFORM_CAPABILITY_UNSUPPORTED`).
- The frontend handles it and shows a friendly message; never swallow an error silently.

## Data states (mandatory in the UI)

Every data consumption has the four states: **loading**, **error** (with retry),
**empty** (a useful empty state), and **success**. No exceptions.

## Tests

- Backend: unit tests on services + e2e on critical flows (auth, permissions,
  **isolation between clients**, connection creation, publishing).
- Mocks only in tests and always labeled as simulation.
- A test that proves multi-tenant isolation is mandatory and cannot be removed.
- Run `pnpm lint && pnpm test` before completing any step of `PLAN.md`.

## Git

- Branch from `master`. Don't commit/push without the user asking.
- Short, imperative messages: `add client CRUD`, `fix target status race`.
- Small, cohesive commits. No `.env`, secrets, or `node_modules`.

## Comments

- Explain **why**, not the obvious. In English.
- `TODO:`/`FIXME:` only with actionable context.
