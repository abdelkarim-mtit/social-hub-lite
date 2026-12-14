# Social Hub Lite

[![CI](https://github.com/abdelkarim-mtit/social-hub-lite/actions/workflows/ci.yml/badge.svg)](https://github.com/abdelkarim-mtit/social-hub-lite/actions/workflows/ci.yml)

An internal hub for multi-client social media management. A lean tool to
**publish content** (posts, images, scheduling) and **handle messages** across
several social networks and several clients — no feeds, no marketing metrics, no
distractions.

> It is **not** a social network. It is **not** a commercial SaaS. It is an
> internal, self-hosted product, used by a team to manage the agency's clients.

## What already works

- **Authentication** (JWT + revocable refresh, argon2) and **role-based
  permissions** (OWNER/ADMIN/EDITOR/SUPPORT) with **multi-tenant isolation** per
  client.
- **Clients**, **team** (invitations), network **connections** (real Bluesky via AT Protocol).
- **Posts:** editor with text + images, publish now / **schedule** / draft /
  cancel, history with per-destination status (BullMQ queue).
- **Media library** (upload validated by magic bytes, storage on disk).
- **Inbox:** conversations per client/platform, reply, resolve, **quick
  replies**, **automatic sync** + **real time (WebSocket)**.
- **Calendar** of posts and **notifications** (bell in the header).
- Security: helmet, rate limiting, encrypted credentials (AES-256-GCM).

Tested with **Bluesky** (real). Other networks (Instagram, Facebook…)
come in as adapters once API approval is granted.

## Stack

- **Frontend:** React + TypeScript + Vite + Tailwind + TanStack Query.
- **Backend:** NestJS 11 + Prisma + PostgreSQL + Redis/BullMQ + socket.io.
- **Monorepo:** pnpm (`apps/api`, `apps/web`, `packages/{database,validation}`).

## Prerequisites

- Docker (for Postgres/Redis) · Node 20+ · pnpm 9+

## Development

```bash
# 1. Infra (Postgres + Redis)
docker compose up -d                     # Postgres runs on port 5433

# 2. Dependencies
pnpm install

# 3. Environment variables — copy and generate strong secrets
cp .env.example .env
node -e "console.log('AUTH_JWT_SECRET='+require('crypto').randomBytes(48).toString('base64'))"
node -e "console.log('APP_ENCRYPTION_KEY='+require('crypto').randomBytes(32).toString('base64'))"
# paste the values into .env

# 4. Shared packages + database
pnpm --filter @shl/validation build
pnpm --filter @shl/database build
pnpm db:generate
pnpm db:migrate        # creates the tables
pnpm db:seed           # platform catalog + default workspace

# 5. Run (in two terminals, or see below)
pnpm --filter @shl/api dev     # API  → http://localhost:3001/api
pnpm --filter @shl/web dev     # Web  → http://localhost:5173
```

Open **http://localhost:5173**, create the first user in **Sign up** (the first
one becomes OWNER).

## Production (self-hosting on the local server)

Brings up the whole stack (Postgres, Redis, API with migrations, Web via nginx):

```bash
cp .env.example .env     # adjust the secrets (see step 3 above)
docker compose -f docker-compose.prod.yml up -d --build
```

- **Web:** http://localhost:8080 (nginx serves the SPA and proxies `/api` and `/socket.io`).
- Migrations run automatically when the API starts.
- Media lives in the `shl-prod-media` volume; the database in `shl-prod-postgres`.

> For platform webhooks/inbox that require public HTTPS (Meta), put a
> reverse proxy with a domain/HTTPS in front, or a tunnel. Do not expose all
> ports to the internet.

## Tests

```bash
cd apps/api && pnpm test        # 21 e2e tests (auth, isolation, publishing, inbox)
```

## Documentation

Architecture, conventions and rules: [`docs/`](./docs/README.md).
Plan and project state: [`PLAN.md`](./PLAN.md).
Guide for AI agents: [`AGENTS.md`](./AGENTS.md).
