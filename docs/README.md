# Documentation — Social Hub Lite

Architecture rules and decisions for the project. Source of truth; if the code
diverges from these documents, one of the two is wrong — align them.

| # | Document | Topic |
|---|---|---|
| — | [`../PLAN.md`](../PLAN.md) | Living execution plan (what to do now) |
| — | [`../AGENTS.md`](../AGENTS.md) | Guide for agents/people — read first |
| 01 | [`01-architecture.md`](./01-architecture.md) | Layers, monorepo, data flow, multi-tenant |
| 02 | [`02-data-model.md`](./02-data-model.md) | Entities, relations, isolation |
| 03 | [`03-conventions.md`](./03-conventions.md) | Code conventions, names, errors, tests |
| 04 | [`04-security.md`](./04-security.md) | Auth, authorization, tokens, uploads |
| 05 | [`05-integrations.md`](./05-integrations.md) | Adapter contract, capabilities, Bluesky |
| 06 | [`06-publishing.md`](./06-publishing.md) | Status machine, queues, idempotency |
| 07 | [`07-ui-guidelines.md`](./07-ui-guidelines.md) | **Complete UI rules** |
| 08 | [`08-roadmap.md`](./08-roadmap.md) | Phases and delivery sequence |

## How to maintain

- Changed an architecture decision? Update the doc **in the same change** as the code.
- Documents are short and normative: they state the rule, they do not tell a story.
- Writing conventions: prose in English, technical terms and code in English.
