# 08 — Roadmap

Delivery sequence. Do not start a phase before the previous one closes its verification.

## Phase 1 — Foundation (CURRENT)

Monorepo, infra (Docker), database + models, auth, workspace/team/permissions,
client CRUD, UI shell + client selector, connection catalog and
**adapter contract**, with **Bluesky** as the real integration. Closes with the
vertical slice: publishing a real text post to Bluesky end to end.
Details in [`../PLAN.md`](../PLAN.md) §3–§4.

**Exit criterion:** green tests (incl. multi-tenant isolation), the app boots from
scratch via the README, a live Bluesky connection actually publishes.

## Phase 2 — Publish Lite

Universal editor (post/image/video/carousel), per-platform caption customization,
stories/reels 9:16, media library, scheduling (BullMQ),
drafts, history and status per target. Generalize the adapters starting from
Bluesky. See [`06-publishing.md`](./06-publishing.md).

## Phase 3 — Unified Inbox

Messages per client and platform. Starts with **Bluesky Chat**; then Meta
subject to eligibility/approval. Conversation list, conversation
window, contact info, filters, unread, resolve, quick replies,
real time via WebSocket. **Infra prerequisite:** a public HTTPS endpoint available 24h
for webhooks (see risk §6 of `PLAN.md`).

## Phase 4 — Calendar & automations

Calendar (monthly/weekly/list), notifications for the team, quick replies,
queue refinement and reprocessing of failures.

## Phase 5 — Production (local server)

Hardened security, auditing, automatic encrypted backup to another device,
monitoring, reverse proxy + stable domain/tunnel, final deploy.

---

## Parallel platform work (bureaucracy)

Start early, since it dominates the schedule:
- Meta: create app, App Review, business verification.

Bluesky doesn't need any of this — which is why it's first.
