# AGENTS.md

Mandatory guide for any AI agent (or person) working in this repo.
Read this **before** writing any code. It applies to the whole tree.

## What this project is

Social Hub Lite: an **internal** multi-client social media management tool.
Publish content and reply to messages, for several clients, without feeds or
metrics. See [`README.md`](./README.md) and [`PLAN.md`](./PLAN.md).

## Reading order

1. [`PLAN.md`](./PLAN.md) — what we are building now and in what order.
2. [`docs/01-architecture.md`](./docs/01-architecture.md) — how the system fits together.
3. The doc for your area (`docs/02`…`docs/07`).
4. The role file in [`.agents/`](./.agents/) that matches your task.

## Unbreakable rules

1. **Multi-tenant isolation.** Every business entity carries `workspace_id`;
   client entities carry `client_account_id`. **No** query may cross clients
   without authorization. This is enforced in the backend, not by hiding
   buttons in the frontend.
2. **Secrets stay in the backend only.** OAuth tokens, app passwords and platform
   sessions are stored encrypted in the backend. Never in the frontend, never in
   git, never in logs.
3. **Integration honesty.** Never mark a post as published before the platform
   confirms it. If the API does not allow the operation, use labeled assisted
   publishing — do not simulate it. Demo mode is always identified in the UI.
4. **No fake functionality.** No dead buttons. Every control has an action and a
   loading, error and empty state.
5. **Decoupled adapters.** Each platform's logic lives behind the
   `PlatformAdapter` contract. The frontend and the domain modules do not know
   the details of any specific network.
6. **Per-target status.** Each publishing destination (`PostTarget`) has its own
   state. One network failing does not fail the others.

## Quick conventions

- **Code comments in English. Docs prose in English.**
- Strict TypeScript; no `any` without a justification in a comment.
- kebab-case file names; PascalCase React components.
- Small, descriptive commits. Branch from `master`; do not commit/push without
  the user asking.
- Before completing a step: run `lint` and `test`. Report honestly what passed,
  what failed and what remains pending.
- Full conventions: [`docs/03-conventions.md`](./docs/03-conventions.md).

## Expected workflow

1. Before a large block, present a short plan.
2. Implement in a verifiable sequence (following `PLAN.md`).
3. Do not try to build the entire product in a single file.
4. Do not replace existing functionality without need.
5. When finished: what is working, what depends on external credentials, what
   still needs platform approval.

## Boundaries

- Do not use scraping, login automation, or bypass API terms/limits.
- Do not turn it into a commercial SaaS (no billing, no multiple workspaces).
- Do not implement mandatory publishing approval (locked decision).
