# 04 — Security

Security is not a feature; it's a constraint on every route and query.

## Authentication

- Passwords with **argon2id** (or bcrypt cost ≥12). Never in plain text.
- Token-based session (short-lived access JWT + refresh, or server-side session). Refresh
  rotatable and revocable.
- Password recovery via a single-use token with expiration.
- Rate limiting on login, recovery, and sensitive write endpoints.
- Global authentication guard: every route is protected by default; public routes
  explicitly marked (`@Public()`).

## Authorization (two axes)

Every protected route validates **role** AND **client access**, on the backend:

1. **Role in the workspace** (`WorkspaceRole`):
   - `OWNER` — full control of the workspace.
   - `ADMIN` — manages clients, connections, team.
   - `EDITOR` — creates, edits, schedules, and publishes content (without managing the team).
   - `SUPPORT` — accesses and replies to messages; does **not** create or publish content
     (unless an explicit additional permission is granted).
2. **Client access** (`ClientMember`): the user only operates on the clients they
   were authorized for. Even an `ADMIN` respects the list, except `OWNER`.

Mechanism:
- An `AuthorizationGuard` resolves, per request, the `workspace_id`, role, and the list
  of authorized `client_account_id`, and injects that context.
- Services receive that context and **filter every query** by it — including
  `findById`. An id from another client returns 404/403, never the data.
- The decision never depends on the frontend. Hiding a button is UX, not security.

## Mandatory test

There is (and remains) an e2e test that proves: a user authorized only for Client A
receives 403/404 when trying to read/write any resource of Client B — posts,
messages, media, connections.

## Platform secrets and tokens

- OAuth tokens, app-passwords, and sessions (e.g. AT Protocol) are **encrypted** at
  rest (AES-256-GCM) with a key in `APP_ENCRYPTION_KEY` (`.env`, outside git).
- Credentials **never** leave the backend: they don't go in API responses, logs,
  error messages, or to the frontend.
- Token renewal when the platform supports it; a refresh failure marks the
  connection as `needs_reauth` and notifies, without breaking other clients.

## Media uploads

- Validate the real type (magic bytes, not just the extension), maximum size, and, when
  applicable, dimensions/duration/codec per platform capability.
- Store in storage (MinIO/S3), never in Postgres; in the database only metadata + key.
- Serve via a signed/expiring URL; non-guessable file names.
- Reject anything that fails validation, with a clear error.

## Network and hosting

- In local production: HTTPS required; reverse proxy; do **not** expose all
  ports. Webhooks only via a dedicated HTTPS endpoint (see the risk in `PLAN.md` §6).
- CORS restricted to known origins.
- Security headers (helmet): HSTS, no-sniff, frameguard (X-Frame-Options), etc.

## Auditing

- `AuditLog` records sensitive actions: create/delete client, connect/disconnect
  a connection, publish, change permissions, invite/remove a user.
- Application logs never contain secrets or credential content.

## Checklist per PR/step

- [ ] Is the new route protected by default? Role and client scope checked?
- [ ] Does the query filter by `workspace_id` (+ `client_account_id`)?
- [ ] No secret in a response, log, or frontend?
- [ ] Input validated with Zod/pipe?
- [ ] Upload validated by real type and size?
