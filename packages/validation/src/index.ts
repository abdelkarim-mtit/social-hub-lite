import { z } from "zod";

// Shared validation schemas. Input boundaries (API pipes + web forms) validate
// against these. Types are inferred so web and api agree on shapes.

export const emailSchema = z.string().trim().toLowerCase().email("validation.email");
export const passwordSchema = z
  .string()
  .min(8, "validation.passwordMin")
  .max(128);

// ── Auth ─────────────────────────────────────────────────────────────────────

export const registerSchema = z.object({
  email: emailSchema,
  password: passwordSchema,
  name: z.string().trim().min(1, "validation.nameRequired").max(120),
});
export type RegisterInput = z.infer<typeof registerSchema>;

export const loginSchema = z.object({
  email: emailSchema,
  password: z.string().min(1, "validation.required"),
});
export type LoginInput = z.infer<typeof loginSchema>;

export const refreshSchema = z.object({
  refreshToken: z.string().min(1),
});
export type RefreshInput = z.infer<typeof refreshSchema>;

export const logoutSchema = z.object({
  refreshToken: z.string().min(1),
});
export type LogoutInput = z.infer<typeof logoutSchema>;

export const requestPasswordResetSchema = z.object({
  email: emailSchema,
});
export type RequestPasswordResetInput = z.infer<typeof requestPasswordResetSchema>;

export const resetPasswordSchema = z.object({
  token: z.string().min(1),
  password: passwordSchema,
});
export type ResetPasswordInput = z.infer<typeof resetPasswordSchema>;

export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1, "validation.currentPasswordRequired"),
  newPassword: passwordSchema,
});
export type ChangePasswordInput = z.infer<typeof changePasswordSchema>;

// ── Workspace / team ───────────────────────────────────────────────────────

export const workspaceRoleSchema = z.enum(["OWNER", "ADMIN", "EDITOR", "SUPPORT"]);
export type WorkspaceRoleInput = z.infer<typeof workspaceRoleSchema>;

// You cannot invite someone directly as OWNER.
export const inviteMemberSchema = z.object({
  email: emailSchema,
  role: z.enum(["ADMIN", "EDITOR", "SUPPORT"]),
});
export type InviteMemberInput = z.infer<typeof inviteMemberSchema>;

export const acceptInvitationSchema = z.object({
  token: z.string().min(1),
  name: z.string().trim().min(1, "validation.nameRequired").max(120),
  password: passwordSchema,
});
export type AcceptInvitationInput = z.infer<typeof acceptInvitationSchema>;

export const changeRoleSchema = z.object({
  role: workspaceRoleSchema,
});
export type ChangeRoleInput = z.infer<typeof changeRoleSchema>;

// ── Clients ─────────────────────────────────────────────────────────────────

export const createClientSchema = z.object({
  name: z.string().trim().min(1, "validation.nameRequired").max(120),
  description: z.string().trim().max(500).optional(),
});
export type CreateClientInput = z.infer<typeof createClientSchema>;

export const updateClientSchema = z.object({
  name: z.string().trim().min(1).max(120).optional(),
  description: z.string().trim().max(500).nullable().optional(),
});
export type UpdateClientInput = z.infer<typeof updateClientSchema>;

export const grantClientAccessSchema = z.object({
  userId: z.string().uuid(),
});
export type GrantClientAccessInput = z.infer<typeof grantClientAccessSchema>;

// ── Connections ─────────────────────────────────────────────────────────────────

// Connect a platform profile to a client. For Bluesky: handle + app password.
export const connectConnectionSchema = z.object({
  platformKey: z.string().min(1),
  handle: z.string().trim().min(1, "validation.handleRequired"),
  appPassword: z.string().min(1, "validation.appPasswordRequired"),
  // Sent once the user picks one of the destinations offered by the API.
  destinationId: z.string().min(1).optional(),
});
export type ConnectConnectionInput = z.infer<typeof connectConnectionSchema>;

// ── Publishing ───────────────────────────────────────────────────────────────

// Default text limit (safe floor, e.g. Bluesky). The real per-network limit comes
// from the platform `capabilities` and is validated per target in the backend.
export const DEFAULT_MAX_TEXT_LENGTH = 300;
// Schema ceiling: fine-grained (per-network) validation happens in the publishing service.
const MAX_TEXT_CEILING = 10000;

export const createPostSchema = z
  .object({
    connectionIds: z.array(z.string().uuid()).min(1, "validation.connectionRequired"),
    text: z.string().trim().max(MAX_TEXT_CEILING, "validation.textTooLong").default(""),
    mediaIds: z.array(z.string().uuid()).max(4, "validation.maxImages").default([]),
    // Per-connection custom caption (overrides `text` for that target).
    captions: z
      .array(
        z.object({
          connectionId: z.string().uuid(),
          text: z.string().trim().max(MAX_TEXT_CEILING),
        }),
      )
      .optional(),
    // ISO UTC (e.g. "2026-12-10T15:30:00.000Z"). Absent = publish now.
    scheduledAt: z.string().datetime({ offset: true }).optional(),
    draft: z.boolean().optional().default(false),
  })
  .refine(
    (d) =>
      d.text.length > 0 ||
      d.mediaIds.length > 0 ||
      (d.captions ?? []).some((c) => c.text.length > 0),
    {
      message: "validation.textOrImage",
      path: ["text"],
    },
  );
export type CreatePostInput = z.infer<typeof createPostSchema>;

export const listPostsFilterSchema = z
  .enum(["all", "scheduled", "draft", "published", "failed"])
  .optional();

// ── Messages ────────────────────────────────────────────────────────────────

export const replyMessageSchema = z.object({
  text: z.string().trim().min(1, "validation.replyRequired").max(1000),
});
export type ReplyMessageInput = z.infer<typeof replyMessageSchema>;

export const conversationStatusSchema = z.object({
  status: z.enum(["OPEN", "PENDING", "RESOLVED"]),
});
export type ConversationStatusInput = z.infer<typeof conversationStatusSchema>;

export const createQuickReplySchema = z.object({
  title: z.string().trim().min(1, "validation.titleRequired").max(80),
  body: z.string().trim().min(1, "validation.textRequired").max(1000),
});
export type CreateQuickReplyInput = z.infer<typeof createQuickReplySchema>;

// ── Articles (long-form dev platforms: dev.to, Hashnode, …) ────────────────────

export const createArticleSchema = z.object({
  connectionIds: z.array(z.string().uuid()).min(1, "validation.connectionRequired"),
  title: z.string().trim().min(1, "validation.titleRequired").max(250),
  bodyMarkdown: z.string().trim().min(1, "validation.textRequired"),
  tags: z.array(z.string().trim().min(1)).max(4).default([]),
  canonicalUrl: z.string().trim().max(500).optional(),
  coverMediaId: z.string().uuid().optional(),
  // ISO UTC. Absent = publish now.
  scheduledAt: z.string().datetime({ offset: true }).optional(),
  draft: z.boolean().optional().default(false),
});
export type CreateArticleInput = z.infer<typeof createArticleSchema>;

export const listArticlesFilterSchema = z
  .enum(["all", "scheduled", "draft", "published", "failed"])
  .optional();

export { z };
export type { ZodSchema, ZodTypeAny, ZodError } from "zod";
