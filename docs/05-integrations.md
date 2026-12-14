# 05 — Integrations

Each platform lives behind a common contract. The domain never knows the details
of a network; it asks the adapter what it supports and sends commands.

## `PlatformAdapter` contract (shape, not final code)

```ts
interface PlatformAdapter {
  readonly platform: PlatformId;            // 'bluesky' | 'meta_instagram' | ...
  capabilities(): PlatformCapability;       // what this network really supports

  // Connection
  connect(input: ConnectInput): Promise<ConnectionResult>;   // stores encrypted credential
  verify(conn: ConnectionRef): Promise<ConnectionHealth>;    // token valid? needs reauth?
  disconnect(conn: ConnectionRef): Promise<void>;

  // Publishing (only the types capabilities() declares)
  publish(conn: ConnectionRef, payload: PublishPayload): Promise<PublishResult>;

  // Messaging (optional per platform)
  fetchConversations?(conn: ConnectionRef): Promise<Conversation[]>;
  sendMessage?(conn: ConnectionRef, msg: OutboundMessage): Promise<MessageResult>;
}
```

`PublishResult` returns `{ status, externalId?, error?, requiresManualAction? }`.
Never return success without confirmation from the platform.

## `PlatformCapability` — declare what's real

Each adapter declares, without optimism:

```ts
interface PlatformCapability {
  post:   { text: boolean; image: boolean; video: boolean; carousel: boolean };
  story:  boolean;
  reel:   boolean;
  schedulingNative: boolean;      // does the platform schedule, or do we?
  autoPublish: boolean;           // can we publish via API without manual action?
  assistedPublish: boolean;       // fallback: we prepare and a human finishes
  messaging: { read: boolean; reply: boolean };
  media: {
    image?: MediaConstraints;     // formats, max size, dimensions
    video?: MediaConstraints;     // + duration, aspect ratio, codec
  };
}
```

Rules:
- The UI only offers what `capabilities()` allows. No incompatible options.
- Before enqueuing, a **compatibility checker** validates the payload
  against the capability. Incompatible → a clear error, not a doomed attempt.
- If `autoPublish=false` but `assistedPublish=true`: prepare the content, media,
  caption, and mark `REQUIRES_MANUAL_ACTION` with instructions. Never fake a send.

## Initial matrix (realistic)

| Platform | Publishing | Messages | Barrier |
|---|---|---|---|
| **Bluesky** | API (AT Protocol) | Chat API | **None — 1st to implement** |
| Meta (IG/FB) | Graph API, by type/eligibility | Messenger / IG for eligible accounts | App Review + verification |
| LinkedIn/Pinterest | Prepare an adapter | Per API | Varies |

Recommended order after Bluesky: Meta (start approval early),
then Bluesky Chat.

## Bluesky (first real integration)

- Protocol: **AT Protocol** (`@atproto/api`). No traditional OAuth, no App Review.
- Connection: handle + **app password** (created by the user in Bluesky). Create a session,
  store the refresh JWT **encrypted**. Never the main password.
- Text publishing: `com.atproto.repo.createRecord` / `agent.post()` helper.
  Store the returned URI/CID as `external_id`.
- Initial capabilities: `post.text=true`, image per Bluesky limits,
  `autoPublish=true`, `schedulingNative=false` (we schedule via BullMQ),
  `messaging` in a later phase.
- Expired-session errors → try refresh; if it fails, `needs_reauth`.

## General rules

- **No scraping, no login automation, no circumventing terms/limits.**
- An adapter that is declared but not implemented exposes honest capabilities and
  responds `PLATFORM_CAPABILITY_UNSUPPORTED` — it does **not** store a fake credential
  nor simulate a valid connection.
- Every credential encrypted on the backend (see [`04-security.md`](./04-security.md)).
- Rate limits and retry/backoff handled in the worker (see [`06-publishing.md`](./06-publishing.md)).
