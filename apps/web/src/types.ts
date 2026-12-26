// API DTO shapes (mirror the backend responses).

export type WorkspaceRole = "OWNER" | "ADMIN" | "EDITOR" | "SUPPORT";

export interface PublicUser {
  id: string;
  email: string;
  name: string;
}

export interface Membership {
  workspaceId: string;
  role: WorkspaceRole;
}

export interface MeResponse {
  user: PublicUser;
  memberships: Membership[];
  clientAccountIds: string[];
}

export interface AuthResult {
  user: PublicUser;
  accessToken: string;
  refreshToken: string;
}

export interface Client {
  id: string;
  name: string;
  description: string | null;
  avatarKey: string | null;
  avatarUrl: string | null;
  createdAt: string;
  connectionsCount: number;
}

export interface WorkspaceMember {
  userId: string;
  email: string;
  name: string;
  role: WorkspaceRole;
  isActive: boolean;
}

export interface Platform {
  id: string;
  key: string;
  name: string;
  isEnabled: boolean;
  implemented: boolean;
  oauth: boolean;
  configured: boolean;
  capabilities: unknown;
}

export type ConnectionStatus =
  | "CONNECTED"
  | "DISCONNECTED"
  | "NEEDS_REAUTH"
  | "ERROR";

export interface Connection {
  id: string;
  platformKey: string;
  platformName: string;
  externalId: string;
  displayName: string | null;
  handle: string | null;
  avatarUrl: string | null;
  status: ConnectionStatus;
  maxTextLength: number;
  maxImages: number;
  createdAt: string;
}

export type PostTargetStatus =
  | "DRAFT"
  | "SCHEDULED"
  | "QUEUED"
  | "PROCESSING"
  | "PUBLISHED"
  | "FAILED"
  | "REQUIRES_MANUAL_ACTION"
  | "CANCELLED";

export interface PostTarget {
  id: string;
  status: PostTargetStatus;
  connectionId: string;
  platformKey: string;
  platformName: string;
  handle: string | null;
  externalId: string | null;
  caption: string | null;
  error: string | null;
}

export interface PostMedia {
  id: string;
  type: MediaType;
  url: string;
}

export interface Post {
  id: string;
  text: string | null;
  status: string;
  scheduledAt: string | null;
  createdAt: string;
  media: PostMedia[];
  targets: PostTarget[];
}

export interface ArticleTarget {
  id: string;
  status: PostTargetStatus;
  connectionId: string;
  platformKey: string;
  platformName: string;
  handle: string | null;
  externalUrl: string | null;
  error: string | null;
}

export interface Article {
  id: string;
  title: string;
  bodyMarkdown: string;
  tags: string[];
  canonicalUrl: string | null;
  status: string;
  scheduledAt: string | null;
  createdAt: string;
  cover: { id: string; url: string } | null;
  targets: ArticleTarget[];
}

export type MediaType = "IMAGE" | "VIDEO";

export interface Media {
  id: string;
  type: MediaType;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  createdAt: string;
  url: string; // protected raw endpoint, fetch with auth
}

export interface Conversation {
  id: string;
  externalId: string;
  contactName: string | null;
  contactHandle: string | null;
  contactAvatarUrl: string | null;
  status: string;
  unreadCount: number;
  lastMessageAt: string | null;
  platformKey: string;
  platformName: string;
}

export interface Message {
  id: string;
  direction: "INBOUND" | "OUTBOUND";
  body: string | null;
  sentAt: string;
  status: string;
}

export interface SyncResult {
  success: boolean;
  conversations: number;
  errors: string[];
}

export interface QuickReply {
  id: string;
  title: string;
  body: string;
}

export interface AppNotification {
  id: string;
  type: string;
  payload: Record<string, unknown> | null;
  readAt: string | null;
  createdAt: string;
}

export interface NotificationsResponse {
  unread: number;
  items: AppNotification[];
}

export interface DashboardSummary {
  clients: number;
  connections: number;
  scheduledPosts: number;
  failedPosts: number;
  pendingMessages: number;
  scheduledArticles: number;
  publishedArticles: number;
}

export interface ApiError {
  error: { code: string; message: string; details?: unknown };
}
