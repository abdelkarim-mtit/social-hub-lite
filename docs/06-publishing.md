# 06 — Publishing, queues and status

## Principle

A `Post` is the content. Each destination is an **independent** `PostTarget`, processed
by its **own BullMQ job**. One network failing never affects the others.

## Status machine (`PostTargetStatus`)

```
         ┌──────────┐
         │  DRAFT   │ (created, not sent yet)
         └────┬─────┘
              │ schedule                 │  publish now
       ┌──────▼──────┐                  │
       │  SCHEDULED  │                  │
       └──────┬──────┘                  │
              │  time reached           │
              ▼                         ▼
          ┌───────┐  enqueue       ┌───────┐
          │ QUEUED│◄───────────────┤ QUEUED│
          └───┬───┘                └───────┘
              │ worker gets
              ▼
         ┌────────────┐
         │ PROCESSING │
         └────┬───┬───┘
     success  │   │  API can't auto-publish
              ▼   ▼
     ┌───────────┐ ┌─────────────────────────┐
     │ PUBLISHED │ │ REQUIRES_MANUAL_ACTION   │
     └───────────┘ └─────────────────────────┘
              │ failure (after retries)
              ▼
          ┌────────┐      cancelled by the user at any pre-publish point
          │ FAILED │      ───────────────────────────► CANCELLED
          └────────┘
```

Valid transitions (summary):
- `DRAFT → SCHEDULED | QUEUED | CANCELLED`
- `SCHEDULED → QUEUED | CANCELLED`
- `QUEUED → PROCESSING | CANCELLED`
- `PROCESSING → PUBLISHED | FAILED | REQUIRES_MANUAL_ACTION`
- `PUBLISHED` and `CANCELLED` are terminal. `FAILED` allows manual re-queueing.

## Queues (BullMQ)

- A single `publish` queue with one job per `PostTarget`. `jobId = postTargetId` →
  **idempotency**: re-queueing the same target does not duplicate it.
- `attempts` with **exponential backoff** for transient errors (rate limit, network).
- A permanent error (invalid payload, revoked credential) does **not** retry →
  it goes straight to `FAILED` with a message.
- Scheduling: a job with a `delay` until `scheduled_at` (stored in UTC).
- The worker updates status + `external_id` + `error` atomically.

## Idempotency and duplication

- Never publish the same target twice. Before sending, re-check that the status
  is still `QUEUED/PROCESSING` and that there is no `external_id`.
- If the platform confirmed but the local write failed, on re-run detect it by
  the `external_id`/dedupe key and reconcile it as `PUBLISHED`.

## Compatibility before queueing

Before creating jobs, validate each payload×connection against `PlatformCapability`
(see [`05-integrations.md`](./05-integrations.md)). An incompatible one does not enter
the queue: it returns an error to the user at creation time.

## Assisted publishing

When `autoPublish=false` and `assistedPublish=true`: prepare media + caption +
hashtags, mark `REQUIRES_MANUAL_ACTION`, show instructions and make the files
available. The user finishes on the platform and marks it as published manually.
**Never** mark `PUBLISHED` automatically in this case.

## Media

- Images/videos in storage; `MediaAsset` references them by key.
- Generate thumbnails when possible. Validate format/size/duration/aspect ratio
  against the destination platform's capability, not against generic values.
- Stories/Reels: 9:16; validate proportion, duration and codec against the capability.

## History

Each `Post`/`PostTarget` stores: client, author, created_at, published_at, destinations,
media, captions (per platform), individual status, error message and
`external_id`. History is queryable and filterable by status.
