# TODO — deferred work / ideas

Items we decided to implement later, with the reason. Source of the current
state: [`PLAN.md`](./PLAN.md).

## Networks with OAuth (Phase 6)

- [ ] **Facebook — publish to Groups.** ⚠️ **Blocked by Meta.** The Groups API
  for third-party apps was discontinued (the `publish_to_groups` permission and
  the POST to `/{group-id}/feed` removed, ~2020–2024). **Not possible via API.** The only
  alternative: *assisted publishing* (prepare the content and the user posts it by hand).
  Re-evaluate if Meta reopens the API.
- [x] **Facebook — Page selection.** DONE: when the token manages several Pages, the
  connect form asks which one to use; the connection stores only that Page's token.
  Older connections holding several Pages refuse to publish until reconnected.
- [x] **Instagram (Business) — publishing.** DONE, **token-paste (no .env)**: the user
  pastes an access token (with `instagram_content_publish`) into the panel; the adapter resolves the
  IG Business account from the token (or from the provided ID) and publishes via the container flow
  (`/media` → `/media_publish`). An image requires a **public URL** (`PUBLIC_MEDIA_BASE_URL`).
  IG requires an image (no text-only). isEnabled=true in the seed.
- [x] **Public media route (signed/temporary).** DONE: `GET /public/media/:id?exp&sig`
  (@Public), with a short HMAC (MediaSigningService, 1h). `loadPostMedia` generates the signed URL
  when `PUBLIC_MEDIA_BASE_URL` is set → unblocks the image on IG without exposing the media.
  Missing at deploy: set `PUBLIC_MEDIA_BASE_URL` (e.g. https://dominio/api) reachable from the internet.
- [x] **Pinterest — publishing (create Pin).** DONE, **token-paste (no .env)**: the user
  pastes an access token (scopes boards:read + pins:write) into the panel; publish creates a Pin on the
  board chosen when connecting, with the image **in base64** (v5 accepts inline — NO public URL needed).
  Requires an image. isEnabled=true in the seed. Reconnect to switch boards.
- [x] **Multiple images on Facebook.** DONE: photos are uploaded unpublished and attached
  to one post (`attached_media`); if any upload fails, no post is created.
- [~] **Token renewal.** Facebook: exchanged for a long-lived token on connect when
  `META_APP_ID`/`META_APP_SECRET` are set. Instagram Login: renewed weekly by the health check.
  **Missing:** LinkedIn (refresh tokens only for approved Marketing Developer Platform
  partners) and Pinterest (needs the OAuth code flow + app credentials). Those, and Instagram
  accounts linked to a Page (~60 days), are flagged for reconnection when the token expires.
- [x] **Instagram — account selection.** DONE: asks which account to use when the token reaches
  several; a typed account ID or @username is honoured.
- [ ] **Hashnode — publication selection.** Uses the first publication of the account.
- [x] **Media dropped silently.** DONE: each adapter declares `maxImages`; publishing is refused
  (composer, API and worker) when a network would leave media out.
- [ ] **Send all media.** LinkedIn images, Instagram carousel, Telegram albums and videos on every
  network are blocked today because the adapters don't send them yet.

## Product / infra

- [ ] Stories/Reels 9:16 (only make sense with Instagram).
- [ ] Automatic encrypted backup + monitoring + domain/HTTPS for webhooks.
- [x] Frontend tests (Vitest + Testing Library) — base set up: utils, API client (storage, error parsing, refresh), ClientAvatar. Expand: pages/flows (login, selector, composer).
- [ ] Nostr — reverted (the `nostr-tools`/`@noble` dep is ESM-only and conflicts with Jest/CJS).
  Reintroducing it would require a dedicated ESM config in jest.
