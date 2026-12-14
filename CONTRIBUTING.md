# Contributing to Social Hub Lite

Thanks for your interest in helping out! This is an **internal, multi-client
social media management tool** (publish content and reply to messages — no
feeds, no metrics). Before writing code, please read
[`AGENTS.md`](./AGENTS.md) — it holds the project's unbreakable rules — and the
[`docs/`](./docs) folder for the area you want to touch.

## Ground rules (non-negotiable)

These come from [`AGENTS.md`](./AGENTS.md) and PRs that break them will not be
merged:

- **No scraping, no login automation, no bypassing platform terms.** Account
  access is only via sanctioned tokens / OAuth.
- **Secrets stay in the backend only** — encrypted at rest, never in the
  frontend, never in git, never in logs.
- **Integration honesty.** Never mark a post as published before the platform
  confirms it. No fake functionality, no dead buttons — every control has an
  action plus loading, error and empty states.
- **Multi-tenant isolation** is enforced in the backend, not by hiding buttons.
- Comments and documentation are written in **English**.

## Tech stack

- **Monorepo:** pnpm workspaces — `apps/api`, `apps/web`,
  `packages/database`, `packages/validation`.
- **Backend:** NestJS 11, Prisma + PostgreSQL, Redis + BullMQ, Socket.IO, JWT,
  AES-256-GCM.
- **Frontend:** Vite + React 18 + TypeScript + Tailwind + TanStack Query, with
  9-language i18n (RTL-aware).

## Getting started

Prerequisites: **Node 20** (see [`.nvmrc`](./.nvmrc)), **pnpm 9**, and **Docker**
(for Postgres + Redis).

```bash
# 1. Install dependencies
pnpm install

# 2. Configure environment
cp .env.example .env            # then fill in the values that apply to you

# 3. Start infrastructure (Postgres + Redis)
pnpm infra:up

# 4. Prepare the database
pnpm db:generate                # generate the Prisma client
pnpm db:migrate                 # apply migrations
pnpm db:seed                    # seed the platform catalog + default workspace

# 5. Run the app (api + web in parallel)
pnpm dev
```

The API runs on `:3001` and the web app on `:5173`.

## Everyday commands

| Command | What it does |
|---|---|
| `pnpm dev` | Run API and web in parallel |
| `pnpm lint` | ESLint across the whole repo |
| `pnpm lint:fix` | ESLint with autofix |
| `pnpm format` | Prettier write |
| `pnpm test` | Run every package's test suite |
| `pnpm build` | Build the apps |
| `pnpm infra:up` / `infra:down` | Start / stop Docker services |

> **Note:** the API test suite is end-to-end and needs a database. It uses a
> **separate** database via `TEST_DATABASE_URL` (set in `.env`) so it never
> touches your dev data.

## Before you open a pull request

1. Branch from `master` with a descriptive name (`feat/…`, `fix/…`, `docs/…`).
2. Keep commits small and descriptive.
3. Run **`pnpm lint`** and **`pnpm test`** locally — CI runs the same checks and
   must be green.
4. In the PR description, state what works, what depends on external
   credentials, and anything still pending.

## Adding a new platform

Each network lives behind the `PlatformAdapter` contract
(`apps/api/src/integrations/platform-adapter.ts`), so adding one does **not**
touch the frontend or the domain modules. The short version:

1. Implement an adapter in `apps/api/src/integrations/adapters/` (implement
   `publishArticle?()` as well if it is a long-form article platform).
2. Register it in `adapter.registry.ts` and `integrations.module.ts`.
3. Add the platform to the catalog in `packages/database/prisma/seed.ts`.
4. Add its connect UI hints in `apps/web/src/pages/ConnectionsPage.tsx`.

See [`docs/05-integrations.md`](./docs/05-integrations.md) for the full contract.

## Reporting bugs and requesting features

Open an issue with clear reproduction steps (for bugs) or the problem you want
solved (for features). Please do not include real tokens or credentials in
issues or logs.

## License

By contributing, you agree that your contributions are licensed under the same
terms as the project.
