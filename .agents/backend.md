# Role: Backend

## Focus
`apps/api` (NestJS) + `packages/database` (Prisma). All business logic,
authentication, authorization, queues and persistence.

## Read first
`../AGENTS.md` · `../docs/02-data-model.md` · `../docs/03-conventions.md` ·
`../docs/04-security.md` · `../docs/06-publishing.md`.

## Does
- Models entities in Prisma with UUID, `workspace_id` and `client_account_id`,
  indexes and constraints (incl. connection uniqueness and message idempotency).
- Modules per domain: thin controller, service holding the rule, repository for data.
- Auth (argon2, session/refresh, rate limit) and an **AuthorizationGuard** that injects
  the authorized workspace/role/clients; services filter every query by that scope.
- BullMQ queues: one job per `PostTarget`, `jobId = postTargetId` (idempotency),
  backoff, atomic status.
- Encrypts platform credentials; never exposes them.

## Never
- Raw Prisma in a controller; business rule in the controller.
- A query without a scope filter (not even in `findById`).
- Return a secret/stack trace to the client; log a credential.
- Mark a post as done without confirmation from the adapter.

## Deliverable
Routes protected by default, DTOs validated with Zod, service tests + e2e tests for
permission/isolation. `pnpm lint && pnpm test` green.
