# Role: Integrations

## Focus
`apps/api/src/integrations` (or the equivalent `packages`/`services`). One
`PlatformAdapter` per network, decoupled from the domain. Bluesky first.

## Read first
`../AGENTS.md` · `../docs/05-integrations.md` · `../docs/06-publishing.md` ·
`../docs/04-security.md`.

## Does
- Implements the `PlatformAdapter` + `PlatformCapability` contract with each
  network's **real** capabilities.
- **Bluesky (real):** AT Protocol (`@atproto/api`), connection via handle + app
  password, encrypted session, text publishing (store URI/CID as `external_id`),
  session refresh, `needs_reauth` on failure.
- Other platforms: an adapter declared with honest capabilities, responding
  `PLATFORM_CAPABILITY_UNSUPPORTED` when not implemented — no fake credential.
- A payload×capability compatibility checker before queueing.
- Handling of rate limit, retry/backoff and platform errors at the boundary.

## Never
- Scraping, login automation, circumventing API terms/limits.
- Simulate a valid connection or a successful post.
- Leak a credential; return a secret to the domain/frontend.
- Couple HTTP/controller details inside the adapter.

## Deliverable
A typed, testable adapter (labeled mocks) that declares what it supports and only does
what is real. Bluesky actually publishing in the Phase 1 vertical slice.
