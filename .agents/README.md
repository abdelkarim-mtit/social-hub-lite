# .agents — Agent roles

Role definitions for AI agents working in this repo. Each file
describes its focus, what to read, what to do and what never to do. **All** of them
start with [`../AGENTS.md`](../AGENTS.md) and follow [`../PLAN.md`](../PLAN.md).

| Role | File | Focus |
|---|---|---|
| Architect | [`architect.md`](./architect.md) | Cross-cutting decisions, coherence, design review |
| Backend | [`backend.md`](./backend.md) | NestJS, Prisma, auth, permissions, queues |
| Frontend | [`frontend.md`](./frontend.md) | React, UI, states, responsiveness |
| Integrations | [`integrations.md`](./integrations.md) | Platform adapters, Bluesky |
| QA | [`qa.md`](./qa.md) | Tests, multi-tenant isolation, verification |

## How to use

- When delegating a task, point the agent to the matching role + the area's docs.
- An agent does not step outside its role without aligning with the Architect.
- Every deliverable goes through the QA checklist before being called done.

> Common golden rule: no fake functionality, client isolation always,
> secrets only in the backend, loading/error/empty states always.
