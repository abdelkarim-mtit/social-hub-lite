# 02 — Data model

PK = UUID on every entity. `created_at`/`updated_at` on all of them. Soft-delete
(`deleted_at`) where deletion needs an audit trail (clients, posts, connections).

## Entities and responsibilities

| Entity | Responsibility | Scope |
|---|---|---|
| `Workspace` | The organization (a single one) | root |
| `User` | Person who accesses the system | global |
| `WorkspaceMember` | user↔workspace link + role | `workspace_id` |
| `WorkspaceInvitation` | Pending invitation | `workspace_id` |
| `ClientAccount` | Managed client/brand | `workspace_id` |
| `ClientMember` | Which users access which clients | `workspace_id`,`client_account_id` |
| `SocialPlatform` | Platform catalog (seed); `capabilities` as JSON¹ | global |
| `SocialConnection` | Profile connected on a platform | `workspace_id`,`client_account_id` |
| `Post` | Original content created (scheduling in `scheduled_at`²) | `workspace_id`,`client_account_id` |
| `PostTarget` | Individual destination of a post (its own status + `scheduled_at`²) | inherits the `Post` scope |
| `PostMedia` | Join `Post`↔`MediaAsset` with order (carousel) | inherits scope |
| `MediaAsset` | Media file (reference to storage) | `workspace_id`,`client_account_id` |
| `Conversation` | Support conversation | `workspace_id`,`client_account_id` |
| `Message` | Message within a conversation | inherits scope |
| `QuickReply` | Reusable quick reply | `workspace_id`,`client_account_id?` |
| `Notification` | Notification for a user | `workspace_id` |
| `AuditLog` | Record of sensitive actions | `workspace_id` |

> ¹ `PlatformCapability` (shape in [`05-integrations.md`](./05-integrations.md)) is
> stored as the JSON column `capabilities` on `SocialPlatform`, not as a separate
> table — the shape is nested/variable and evolves without a migration.
> ² There is no `ScheduledPost` entity: scheduling lives in `Post.scheduled_at` and,
> per destination, in `PostTarget.scheduled_at` (stored in UTC).

## Essential relations

- `Workspace` 1─N `ClientAccount`.
- `ClientAccount` 1─N `SocialConnection` (and **N connections to the same platform** are
  allowed — don't enforce uniqueness per platform).
- `SocialConnection` N─1 `SocialPlatform`.
- `ClientAccount` 1─N `Post`; `Post` 1─N `PostTarget`; each `PostTarget` N─1
  `SocialConnection`.
- `ClientAccount` 1─N `Conversation`; `Conversation` 1─N `Message`; `Conversation`
  N─1 `SocialConnection` (knows which profile/platform it came from).
- `User` N─N `Workspace` via `WorkspaceMember`; `User` N─N `ClientAccount` via
  `ClientMember`.

## Constraints and indexes (minimum)

- `SocialConnection`: unique by (`client_account_id`, `platform_id`, `external_id`).
  Prevents connecting the same profile twice.
- `Message`: unique by (`connection_id`, `external_message_id`). **Ingestion
  idempotency** — webhooks redeliver; don't duplicate.
- `PostTarget`: index by (`post_id`), (`status`), (`scheduled_at`).
- Index by `workspace_id` and `client_account_id` on every scoped entity
  (queries always filter by them).

## Roles (enum `WorkspaceRole`)

`OWNER` · `ADMIN` · `EDITOR` · `SUPPORT`. Semantics in
[`04-security.md`](./04-security.md).

## Publishing status (enum `PostTargetStatus`)

`DRAFT` · `SCHEDULED` · `QUEUED` · `PROCESSING` · `PUBLISHED` · `FAILED` ·
`REQUIRES_MANUAL_ACTION` · `CANCELLED`. State machine in
[`06-publishing.md`](./06-publishing.md).

## Secrets in the database

Platform credentials (OAuth tokens, app-passwords, AT Protocol sessions) live
in an encrypted column of `SocialConnection` (e.g. `encrypted_credentials`), **never**
in plain text and **never** returned to the frontend. Symmetric encryption with a key in
`.env` (see [`04-security.md`](./04-security.md)).

## Scope rule (repeated because it matters)

Every repository/service receives the `workspace_id` and, when applicable, the list of
authorized `client_account_id`, and **always filters by them** — including in
`findById`. Never trust an id coming from the client without checking scope.
