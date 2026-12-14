# PLAN.md — Social Hub Lite

Living execution plan. Updated as we progress. Each item has a state:
`[ ]` pending · `[~]` in progress · `[x]` done · `[!]` blocked.

---

## 0. Locked decisions (do not reopen without a strong reason)

| Decision | Choice |
|---|---|
| Use | Posts **and** messages |
| Users | Team (multi-user, a single internal workspace) |
| Publishing | Hybrid: automatic when the API allows, assisted when it does not |
| Post approval | **No** (editors publish directly) |
| Hosting | Local server (see risk in §6) |
| Goal | Internal use (not commercial SaaS) |
| Approach | **Complete foundation (Phase 1)** before the modules |
| 1st real integration | **Bluesky** (AT Protocol) |
| Project location | `~/Developer/Personal/social-hub-lite` |

---

## 1. Architecture in one sentence

A monorepo with a **React frontend** (presentation only), a **NestJS backend**
(all logic, permissions and tokens) and a **decoupled integrations layer** with
one adapter per platform that declares its own capabilities. Multi-tenant
isolation by `workspace_id` + `client_account_id` in every query. Details in
[`docs/01-architecture.md`](./docs/01-architecture.md).

---

## 2. Stack

- **Frontend:** React + TypeScript + Vite · Tailwind + shadcn/ui · Lucide ·
  React Router · TanStack Query · React Hook Form + Zod.
- **Backend:** Node + NestJS · PostgreSQL · Prisma · Redis + BullMQ · WebSockets.
- **Infra:** Docker Compose · S3-compatible storage (local MinIO) · `.env`.

---

## 3. Phase 1 — Foundation (CURRENT SCOPE)

Execution order. Do not skip steps; each block ends with verification.

### 3.1 Monorepo & infra
- [x] Monorepo structure (`apps/web`, `apps/api`, `packages/*`).
- [x] `docker-compose.yml`: Postgres, Redis, MinIO. (syntax validated)
- [x] Complete and documented `.env.example`.
- [~] Dev scripts (`dev`, `build`, `test`, `lint`, `db:migrate`). (defined at the root; each app still needs to implement them)
- [~] ESLint + Prettier + shared tsconfig. (`tsconfig.base.json` + Prettier ready; ESLint still missing)
- **Verify:** `docker compose up` brings up the services; `pnpm dev` starts web+api.

### 3.2 Database & models ✅
- [x] Prisma schema with all entities (see [`docs/02-data-model.md`](./docs/02-data-model.md)).
- [x] UUIDs as PK; `workspace_id` on every business entity; `client_account_id` where applicable.
- [x] Indexes and constraints (connection uniqueness, message idempotency, etc.).
- [x] Migrations + minimal seed (default workspace, catalog of 10 platforms).
- **Verified:** `init` migration applied (18 tables); seed populated 10 platforms (1 enabled: Bluesky) + default workspace.

### 3.3 Authentication ✅
- [x] Sign up, login, logout, password recovery, secure sessions.
- [x] Password hashing (argon2 via @node-rs/argon2), access JWT + opaque refresh with rotation/revocation (`sessions` table).
- [x] Global authentication guard (`JwtAuthGuard` as `APP_GUARD`; opt-out with `@Public()`).
- [x] NestJS 11 scaffolded (`apps/api`): config, `PrismaService`, health (`/api/health` with a DB ping), structured error filter, Zod validation pipe.
- **Verified:** 4 e2e tests pass (register→tokens, `/me` without token→401, `/me` with token→user, weak password→400). Full flow also validated via curl (refresh rotates+revokes, login/wrong password→401, duplicate email→409).

### 3.4 Workspace, team & permissions ✅
- [x] Role model: `OWNER`, `ADMIN`, `EDITOR`, `SUPPORT` (global guards Jwt→WorkspaceContext→Roles).
- [x] Per-client permissions (`ClientMember`): `ClientAccessGuard` + scope filter in the service (admins see everything; others only their clients).
- [x] User invitation (`/workspace/invitations`) + public acceptance + role change + deactivation (with a last-OWNER lock).
- [x] **Authorization guard** validates role AND client access in the backend; `@AuthCtx()` injects `{ role, clientAccountIds, isAdmin }`.
- **Verified:** isolation e2e test (6 cases) proves that a Client A user gets 403 on Client B; EDITOR cannot create a client; OWNER sees everything. **10/10 tests green.**

### 3.5 Client management (CRUD — backend ✅)
- [x] Backend: create/edit/delete (soft-delete) + get/list + client members.
- [x] List + search by name (`?q=`, case-insensitive) + `connectionsCount` per client.
- [ ] Avatar upload (depends on storage/MinIO — Phase 2).
- [ ] Individual client page (frontend — block 3.6).
- **Verified (backend):** CRUD + search via curl; isolation covered by a test. UI states and the individual page belong to 3.6.

### 3.6 Main interface (shell) ✅
- [x] `apps/web` (Vite+React+TS+Tailwind): sidebar + header + main area; light/dark theme by tokens.
- [x] Global client selector (switches the context; persisted in localStorage).
- [x] Dashboard: compact cards (clients, connected networks, scheduled/messages labeled "coming soon").
- [x] Login (RHF+Zod), protected routes (RequireAuth), API client with automatic refresh.
- [x] Pages: Clients (list+search+create, gated by role), Team (members), honest placeholders (Posts/Messages/etc.).
- **Verified (Playwright):** real login UI→API→DB, dashboard with real data, navigation, **0 console errors**; production build + typecheck clean.

### 3.7 Connections catalog + adapter contract ✅
- [x] Catalog of the 10 platforms in `GET /platforms` (with `implemented`/`isEnabled`) + catalog UI.
- [x] `PlatformAdapter` contract + `AdapterRegistry` + `CryptoService` (AES-256-GCM for credentials).
- [x] Connect/disconnect UI + status + profile identification (Connections page).
- [x] **Bluesky:** real adapter (`@atproto/api`, login via app password, session encrypted in the backend).
- [x] Other platforms: declared with real capabilities and `implemented=false` ("coming soon"), WITHOUT fake credentials.
- **Ready for final user verification:** connect a real Bluesky account via the UI and display the handle (needs your credentials).

### 3.8 Foundation tests & documentation
- [ ] Tests: auth, permissions, isolation between clients, client CRUD, connection creation.
- [ ] Install `README` + `.env.example`.
- **Verify:** test suite green; app comes up from scratch by following the README.

**Phase 1 output:** a real internal-SaaS foundation, with a live Bluesky
connection, ready to receive the Publish Lite module.

---

## 4. Bluesky vertical slice (within Phase 1, end-to-end proof) ✅

- [x] Create a simple `Post` (text) → composer in the Posts UI.
- [x] Generate 1 `PostTarget` per connection → enqueue in BullMQ → worker calls the adapter.
- [x] Target status evolves `QUEUED → PROCESSING → PUBLISHED` with `external_id` (+ reconciles the Post status).
- [x] An error becomes `FAILED` with a message, without taking down other targets; idempotency guaranteed.
- **Verified:** 3 e2e tests of the publishing machine (fake adapter): PUBLISHED, isolated FAILED, idempotent. Real post on Bluesky: awaits user credentials.

This validates: the data model, the queue, the adapter, per-target status and the
status UI — the skeleton of everything that comes next.

---

## 4b. Phase 2 — Publish Lite (IN PROGRESS)

Storage decision: **local disk** (`StorageService` + `LocalDiskStorage`, folder
`./data/uploads`, gitignored) instead of MinIO/S3 — local hosting, no dependency
on an external registry; the architecture swaps to S3 later without touching the
domain.

- [x] 2.1 Disk storage + media upload (`MediaAsset`) + file serving + library (backend). **Verified:** PNG upload, serving with content-type, rejection of a fake file by magic bytes, delete + disk cleanup.
- [x] 2.2 UI: media library (grid, upload, delete), with `AuthImage` (authenticated fetch → object URL). **Verified** (Playwright): image upload appears in the grid, 0 errors. Bonus: fixed a race condition bug in token refresh (dedupe of concurrent refreshes).
- [x] 2.3 Editor: attach media (up to 4 images) to the post + **real embed on Bluesky** (`uploadBlob`); post DTO with media; composer with selector. **Verified:** e2e test proves the media reaches the adapter in `processTarget` (14/14). **Per-network caption customization DONE:** `createPost` accepts `captions[]`, writes `PostTarget.caption`, `processTarget` uses `caption ?? body`; the composer has a "Customize text per network" toggle with a field per connection. Tests: backend (caption per target) + frontend (per-network flow). **Draft editing DONE:** `PATCH /clients/:id/posts/:postId` (`updateDraft`, DRAFT status only) rewrites text/media/targets/captions; an "Edit" button on the card loads the draft into the composer. Tests: backend (edit + reject non-draft) + frontend (load and save via PATCH).
- [⏸] 2.4 Stories/Reels 9:16 — **deferred**: Bluesky does not support it (capability `story/reel=false`); only makes sense with Instagram (which depends on API approval).
- [x] 2.5 Scheduling (BullMQ `delay`, UTC) + drafts + cancel + filterable history (tabs). **Verified:** 16 e2e tests (incl. draft→cancel, schedule→cancel) + smoke of the routes (filter, publish, cancel).
- **Verified:** media upload, attach to a post, publish/schedule/draft/cancel; media served scoped per client; real embed on Bluesky.

## 4c. Phase 3 — Unified Inbox (IN PROGRESS)

- [x] 3.1 Messaging: adapter contract (`fetchConversations`/`sendMessage`), `BlueskyAdapter` via Bluesky Chat (proxy), `MessagingService` (idempotent sync + reply) + endpoints + inbox UI (list/thread/reply/sync). **Verified:** 19 e2e tests (3 for messaging: sync, idempotency, reply); UI renders. A real Bluesky DM requires an app password with DM access (user action).
- [x] 3.2 Mark resolved/reopen + status filter + quick replies (CRUD + picker) + **automatic sync** (worker, `MESSAGING_SYNC_INTERVAL_MS`) + **real time** (socket.io WebSocket with JWT auth + per-client rooms, refetch fallback). **Verified:** 21 e2e tests; gateway and worker active in the logs; socket.io connects/authenticates/subscribes (confirmed in the browser).
- [ ] 3.3 Meta (depend on approval + public 24h HTTPS webhook).

## 4d. Phase 4 — Calendar & notifications

- [x] Post calendar (monthly Mon–Sun grid, month navigation, "upcoming scheduled"). **Verified** in the browser.
- [x] Notifications: model + endpoints (list/mark read/all) + bell in the header (counter + dropdown) + `post.failed` event to the author. **Verified:** 21 tests + smoke; the bell renders.
- [ ] Notifications on more events (new message, scheduled post published) + real time on the bell.

## 4e. Phase 5 — Production (IN PROGRESS)

- [x] Security: **helmet** (headers) + **rate limiting** (@nestjs/throttler; 5/min on the auth routes, friendly 429). **Verified:** 6th login → 429; headers present.
- [x] Dockerization: `apps/api/Dockerfile` (multi-stage, Prisma, argon2) + `apps/web/Dockerfile` (nginx + proxy `/api` and `/socket.io`) + `docker-compose.prod.yml` + `.dockerignore`. **Verified:** both images build; compose valid.
- [x] README with dev and production instructions.
- [ ] Automatic encrypted backup + monitoring + domain/HTTPS for webhooks (once Meta is in place).

## 4f. Polish
- [x] Dashboard with real data (`GET /dashboard` endpoint): clients, connected networks, scheduled, pending messages, failures — clickable cards, no "coming soon" placeholders. **Verified** in the browser.
- [x] Real **Settings** page (profile + theme + **change password** via `POST /auth/change-password`). All navigation tabs are now real pages — zero placeholders. **Verified:** smoke (wrong current password → 401).
- [x] **New message** notification (manual/automatic sync → bell notifies the client's members + admins; clicking goes to the inbox). **Verified:** 22 e2e tests.
- [x] **Client avatar/logo**: upload (validated by magic bytes, 5MB) + serving + display in the header and cards + version-based cache-busting. **Verified:** smoke (upload → raw 200 image/png) + UI.
- [x] **ESLint** (ESLint 9 flat config, api+web monorepo, react-hooks). `pnpm lint` green (0 errors).
- [x] **Custom client selector** (accessible dropdown with avatars, replacing the native `<select>`). **Verified** in the browser.
- [x] **UI robustness/security:** `ErrorBoundary` (prevents a white screen), reusable `ConfirmDialog`, **delete client with confirmation** (fills the 3.5 spec gap) + confirmation when disconnecting a network. **Verified** in the browser.
- [x] **2nd real network: Mastodon** (open API, access token — no App Review). Adapter (text + images), seed enabled, connection form adapted per platform (Bluesky vs Mastodon). **Verified:** 25 e2e tests (3 new ones for the adapter, mocked fetch) + catalog/form in the browser.
- [x] **Verify connection** (re-checks the session/token → CONNECTED or NEEDS_REAUTH) + status in the UI (Verify button). Closes the connect→verify→disconnect cycle. **Verified against real Bluesky** (valid session → CONNECTED, `lastVerifiedAt` updated) + 27 e2e tests (2 new ones).
- [x] **Auto-verification of connections** (worker `CONNECTION_VERIFY_INTERVAL_MS`, default 6h): re-verifies in the background, marks NEEDS_REAUTH and **notifies** (`connection.reauth` → bell → /conexoes). **Verified:** 29 e2e tests (2 new ones).
- [x] **Expanded test coverage → 45 tests (9 suites):** +crypto (AES-GCM round-trip/tamper), +file-sniff (magic bytes), +role permissions (EDITOR/SUPPORT blocked in the backend).
- [x] **+2 real networks: Pixelfed** (reuses the Mastodon adapter) **and Telegram** (Bot API, text+image). Now **4 real networks** (Bluesky, Mastodon, Pixelfed, Telegram); seed enabled; per-platform connection forms. **Verified:** 48 e2e tests (3 new ones for Telegram) + catalog in the browser.
- [ ] stories/reels (once IG is in place) · Nostr · more refinements.

## 4g. Phase 6 — Networks with OAuth (App Review)

OAuth2 flow: start (redirect to the authorization) → callback (exchange `code`
for a token) → encrypted connection. Generic infra, then providers.

- [x] 6.1 **OAuth infra:** `OAuthProvider` contract, `OAuthStateService` (anti-CSRF state JWT),
  endpoints `oauth/:platform/start` (authenticated) and `oauth/callback` (public, redirects),
  `oauth`/`configured` flags in the catalog, UI that redirects + return banner. **Verified:** 53 tests (state round-trip, gating without credentials → OAUTH_NOT_CONFIGURED).
- [x] 6.2 **Meta (Facebook):** `MetaAdapter` with authorize (dialog) + exchange (Graph API) + `/me`. **Verified:** tests with mocked fetch (authorization URL, code exchange, isConfigured). **To enable:** `META_APP_ID`/`META_APP_SECRET` in `.env` + register the redirect URI in the Meta app.
- [x] 6.3 **Publishing to Facebook (Pages):** on connect it fetches `/me/accounts` (Pages + Page tokens); publish via `/{page}/feed` (text) or `/{page}/photos` (image). **Verified:** tests with mocked fetch. Page selection (when there are several) and IG Business → [`TODO.md`](./TODO.md).
- [x] 6.4 **LinkedIn** (OAuth + text publishing via `ugcPosts`) and **Pinterest** (OAuth/connection; creating a Pin needs board+image → TODO). **Verified:** authorize/exchange/publish tests (mocked fetch). **7 networks implemented.**
- **Facebook Groups:** ⚠️ not possible via API (Meta discontinued it) — see [`TODO.md`](./TODO.md).
- **Note:** for production, the callback needs **public HTTPS**; in dev, `http://localhost`.

## 5. Following phases (do not start before Phase 1 closes)

- **Phase 2 — Publish Lite:** universal editor, per-platform customization,
  stories/reels 9:16, media library, scheduling, history. [`docs/06-publishing.md`](./docs/06-publishing.md).
- **Phase 3 — Unified Inbox:** messages per client/platform; starts with Bluesky
  Chat and then Meta depending on eligibility.
- **Phase 4 — Calendar & automations:** calendar, queues, notifications, quick replies.
- **Phase 5 — Production:** security, auditing, backup, deploy on the local server.

Detailed roadmap: [`docs/08-roadmap.md`](./docs/08-roadmap.md).

---

## 6. Active risks (always re-evaluate)

1. **Local hosting × webhooks/inbox.** Messages and scheduling require public
   24h HTTPS. Before Phase 3, decide: mini-PC/dedicated server + stable
   tunnel/domain. Do not open all ports to the internet.
2. **Platform approvals.** Meta (App Review + verification). The real timeline is
   dominated by this, not by code. Bluesky does not have this barrier — that is why it is 1st.
3. **Scope.** Resist building 10 platforms at once. One complete vertical, then
   generalize.
4. **Media in Postgres.** Never store large binaries in the database — use storage.

---

## 7. Golden rules (apply to humans and agents)

- Do not create fake functionality or a button without an action.
- Do not simulate an integration as if it were real; demo mode always labeled.
- Do not mix data between clients — `client_account_id` in every query.
- Tokens/secrets in the backend only, encrypted; never in the frontend or in git.
- Always have states: loading, success, error, empty.
- Run tests and lint before completing any step.
- Before implementing a block, present a short plan; then implement in a verifiable sequence.

> Code conventions: [`docs/03-conventions.md`](./docs/03-conventions.md) ·
> Security: [`docs/04-security.md`](./docs/04-security.md).
