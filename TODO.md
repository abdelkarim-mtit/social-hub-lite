# TODO — deferred work / ideas

Items we decided to implement later, with the reason. Source of the current
state: [`PLAN.md`](./PLAN.md).

## Networks with OAuth (Phase 6)

- [ ] **Facebook — publish to Groups.** ⚠️ **Blocked by Meta.** The Groups API
  for third-party apps was discontinued (the `publish_to_groups` permission and
  the POST to `/{group-id}/feed` removed, ~2020–2024). **Not possible via API.** The only
  alternative: *assisted publishing* (prepare the content and the user posts it by hand).
  Re-evaluate if Meta reopens the API.
- [ ] **Facebook — Page selection.** Today we publish to the user's first Page.
  Allow choosing which Page (when the account has several) and save one connection per
  Page, with each one's Page access token.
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
  first board with the image **in base64** (v5 accepts inline — NO public URL needed).
  Requires an image. isEnabled=true in the seed. Future improvement: choose the board (today it uses the 1st).
- [ ] **Multiple images on Facebook** (carousel/attached_media) — today only 1 photo.
- [ ] **OAuth token renewal** (Meta long-lived tokens; LinkedIn/Pinterest refresh).

## Product / infra

- [ ] Stories/Reels 9:16 (only make sense with Instagram).
- [ ] Automatic encrypted backup + monitoring + domain/HTTPS for webhooks.
- [x] Frontend tests (Vitest + Testing Library) — base set up: utils, API client (storage, error parsing, refresh), ClientAvatar. Expand: pages/flows (login, selector, composer).
- [ ] Nostr — reverted (the `nostr-tools`/`@noble` dep is ESM-only and conflicts with Jest/CJS).
  Reintroducing it would require a dedicated ESM config in jest.
