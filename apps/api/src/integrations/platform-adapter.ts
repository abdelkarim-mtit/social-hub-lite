// Contract every platform integration implements. The domain talks to adapters
// only through this interface — it never knows a platform's specifics.

export interface ConnectInput {
  handle: string;
  appPassword: string;
  // Which destination to publish to, when the credential reaches several.
  destinationId?: string;
}

// A place inside the account that receives the posts (e.g. a Facebook Page).
export interface ConnectionDestination {
  id: string;
  name: string;
}

// Thrown by connect() when the credential reaches several destinations and none
// was chosen. Guessing could publish one client's content on another's profile.
export class DestinationRequiredError extends Error {
  constructor(readonly destinations: ConnectionDestination[]) {
    super("Choose where to publish");
  }
}

// Resolve the chosen destination. A single one needs no choice; several do.
export function selectDestination<T extends ConnectionDestination>(
  available: T[],
  destinationId?: string,
): T {
  if (destinationId) {
    const chosen = available.find((d) => d.id === destinationId);
    if (!chosen) {
      throw new Error("The chosen destination is not available for this credential");
    }
    return chosen;
  }
  const [only, ...others] = available;
  if (!only) throw new Error("No destination available for this credential");
  if (others.length > 0) {
    // Copy id/name only: the source objects may carry secrets (Page tokens).
    throw new DestinationRequiredError(
      available.map(({ id, name }) => ({ id, name })),
    );
  }
  return only;
}

export interface ConnectionResult {
  externalId: string; // id of the profile on the platform (e.g. Bluesky DID)
  displayName?: string;
  handle?: string;
  avatarUrl?: string;
  credentials: string; // opaque JSON; the caller encrypts it before storing
}

export interface ConnectionRef {
  externalId: string;
  credentials: string; // decrypted JSON
}

export interface PublishMedia {
  bytes: Buffer;
  mimeType: string;
  alt?: string;
  // Public URL to the asset, when PUBLIC_MEDIA_BASE_URL is configured. Required by
  // platforms that fetch media by URL (Instagram) instead of accepting bytes.
  url?: string;
}

export interface PublishPayload {
  text: string;
  media?: PublishMedia[];
}

export type PublishStatus = "PUBLISHED" | "FAILED" | "REQUIRES_MANUAL_ACTION";

export interface PublishResult {
  status: PublishStatus;
  externalId?: string; // id/URI of the post on the platform
  error?: string;
  // Rotated credentials to persist (e.g. a refreshed Bluesky session). When set,
  // the caller re-encrypts and stores them so the next call uses the fresh token.
  credentials?: string;
}

// Result of re-checking a connection whose credentials may rotate on use.
export interface ReverifyResult {
  ok: boolean;
  // Fresh credentials to persist when the session was refreshed; null otherwise.
  credentials: string | null;
}

// ── Messaging ────────────────────────────────────────────────────────────────

export type MessageDirection = "INBOUND" | "OUTBOUND";

export interface InboundMessage {
  externalMessageId: string;
  direction: MessageDirection;
  body: string;
  sentAt: Date;
}

export interface InboundConversation {
  externalId: string;
  contactName?: string;
  contactHandle?: string;
  contactAvatarUrl?: string;
  lastMessageAt?: Date;
  messages: InboundMessage[];
}

export interface OutboundMessage {
  conversationExternalId: string;
  text: string;
}

export interface FetchConversationsResult {
  conversations: InboundConversation[];
  // Rotated credentials to persist (same self-heal as PublishResult.credentials).
  credentials?: string;
}

export interface SendMessageResult {
  externalMessageId: string;
  sentAt: Date;
  // Rotated credentials to persist (e.g. a refreshed Bluesky session).
  credentials?: string;
}

// ── Articles (long-form dev platforms: dev.to, Hashnode, …) ────────────────────

export interface ArticlePayload {
  title: string;
  bodyMarkdown: string;
  tags?: string[];
  canonicalUrl?: string;
  published: boolean; // false = save as a draft on the platform
  // Public URL to the cover image, when available.
  coverImageUrl?: string;
}

export interface ArticleResult {
  status: PublishStatus;
  externalId?: string; // id of the article on the platform
  externalUrl?: string; // the published article URL
  error?: string;
}

// ── OAuth2 (for platforms behind an authorization redirect, e.g. Meta) ─────────

export interface OAuthStartParams {
  redirectUri: string;
  state: string;
}

export interface OAuthExchangeParams {
  code: string;
  redirectUri: string;
}

export interface OAuthProvider {
  // Whether the app credentials (client id/secret) are present in the environment.
  isConfigured(): boolean;
  // The provider's authorization URL to redirect the user to.
  getAuthorizationUrl(params: OAuthStartParams): string;
  // Exchange the returned `code` for a token and return the connection.
  exchangeCode(params: OAuthExchangeParams): Promise<ConnectionResult>;
}

export interface PlatformAdapter {
  readonly key: string;
  // How many images publish() really sends today. This is about our adapter, not
  // the platform: `capabilities` in the catalog describes what the network supports.
  // Posts beyond it are refused, never published with media missing.
  readonly maxImages: number;
  connect(input: ConnectInput): Promise<ConnectionResult>;
  verify(ref: ConnectionRef): Promise<boolean>;
  publish(ref: ConnectionRef, payload: PublishPayload): Promise<PublishResult>;

  // Optional — platforms whose stored credentials rotate on use (e.g. Bluesky AT
  // Protocol sessions). When present, the health check uses it instead of verify()
  // and persists any refreshed credentials, so the connection self-heals.
  reverify?(ref: ConnectionRef): Promise<ReverifyResult>;

  // Present on OAuth-based platforms; token-paste platforms leave it undefined.
  readonly oauth?: OAuthProvider;

  // Optional — only platforms that support DMs implement these.
  fetchConversations?(ref: ConnectionRef): Promise<FetchConversationsResult>;
  sendMessage?(
    ref: ConnectionRef,
    msg: OutboundMessage,
  ): Promise<SendMessageResult>;

  // Optional — long-form article platforms (dev.to, Hashnode, …) implement this
  // instead of publish(). Social adapters leave it undefined; article adapters
  // leave publish() returning an honest "unsupported" result.
  publishArticle?(
    ref: ConnectionRef,
    article: ArticlePayload,
  ): Promise<ArticleResult>;
}

// Why this adapter can't send all of the media, or null when it can. No adapter
// sends videos yet.
export function describeMediaProblem(
  platformName: string,
  maxImages: number,
  media: { mimeType: string }[],
): string | null {
  if (media.some((m) => !m.mimeType.startsWith("image/"))) {
    return `${platformName}: publishing videos is not supported yet`;
  }
  if (media.length <= maxImages) return null;
  return maxImages === 0
    ? `${platformName}: publishing images is not supported yet`
    : `${platformName}: at most ${maxImages} image(s) per post, got ${media.length}`;
}

// DI token for the array of registered adapters.
export const PLATFORM_ADAPTERS = "PLATFORM_ADAPTERS";
