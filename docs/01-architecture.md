# 01 — Architecture

## Layered view

```
┌──────────────────────────────────────────────────────────────┐
│  apps/web  (React + TS)        — ONLY presentation & UI state│
│  never holds secrets, never talks directly to external APIs  │
└───────────────┬──────────────────────────────────────────────┘
                │  REST + WebSocket (JSON)
┌───────────────▼──────────────────────────────────────────────┐
│  apps/api  (NestJS)            — all business logic          │
│  ┌────────────┬──────────────┬───────────────┬────────────┐  │
│  │  auth      │  workspaces  │  clients      │  media     │  │
│  │  publishing│  messaging   │  connections  │  ...       │  │
│  └────────────┴──────────────┴───────────────┴────────────┘  │
│                      │ uses                                  │
│  ┌───────────────────▼──────────────────────────────────┐    │
│  │  integrations/  — PlatformAdapter per network        │    │
│  │  bluesky · meta · ...                                │    │
│  └──────────────────────────────────────────────────────┘    │
└──────┬───────────────┬───────────────┬───────────────────────┘
       │               │               │
   PostgreSQL      Redis+BullMQ     S3 storage (MinIO)
   (Prisma)        (queues/jobs)    (media, binaries)
```

## Monorepo

```
social-hub-lite/
├── apps/
│   ├── web/              # React + Vite
│   └── api/              # NestJS
├── packages/
│   ├── database/         # Prisma schema, client, migrations
│   ├── shared-types/     # shared types web↔api (DTOs, enums)
│   ├── validation/       # reused Zod schemas
│   └── ui/               # shared shadcn components (if needed)
├── docs/
└── docker-compose.yml
```

Manager: **pnpm workspaces**. Build/orchestration: root scripts (or Turbo
if the gain justifies it — don't introduce it before it's needed).

## The golden rule of layers

- **web** knows nothing about Prisma, tokens, or platform details. It only consumes
  the `apps/api` API and renders.
- **api/domain modules** (publishing, messaging…) know nothing about the details of
  any specific network — they talk to `integrations/` through the contract.
- **integrations/** knows nothing about HTTP/controllers — it receives domain commands
  and returns typed results.

Dependencies point inward. Nothing outside knows the details of what's inside.

## Multi-tenant (critical)

Three levels, in this order:

1. **Workspace** — the organization (a single, internal one). The root of everything.
2. **ClientAccount** — the managed client/brand. Isolated environment.
3. **SocialConnection** — a profile connected on a platform. There can be
   **multiple connections to the same platform** within the same client.

Rules:
- Every business entity has a `workspace_id`.
- Entities tied to a client also have a `client_account_id`.
- **No** query runs without the workspace scope + (when applicable) the
  authorized client. See [`04-security.md`](./04-security.md) for the mechanism.
- The platform name is **never** a connection identifier. Each connection has an
  internal `id` (UUID) and an `external_id` (id on the platform).

## Publishing flow (summary)

1. A user creates a `Post` (content + media) within a client.
2. They select N connections → generates N `PostTarget` (one per destination).
3. Each target becomes an **independent BullMQ job**.
4. The worker calls the connection's `PlatformAdapter`.
5. The target status evolves independently; `external_id` stored on success.

Details: [`06-publishing.md`](./06-publishing.md).

## Real time

New messages and publishing status changes reach the frontend via
**WebSocket**, with a fallback to TanStack Query refetch. Dates are always in **UTC**
on the backend; conversion to the configured timezone happens only at the presentation layer.

## What NOT to do

- Business logic in the frontend.
- Calling an external API from the browser.
- Coupling a domain module to a specific platform.
- Storing large binaries in Postgres (they go to storage).
