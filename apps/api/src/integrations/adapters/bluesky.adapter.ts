import { Injectable, Logger } from "@nestjs/common";
import { AtpAgent, type AtpSessionData } from "@atproto/api";
import type {
  ConnectInput,
  ConnectionRef,
  ConnectionResult,
  FetchConversationsResult,
  InboundConversation,
  OutboundMessage,
  PlatformAdapter,
  PublishPayload,
  PublishResult,
  ReverifyResult,
  SendMessageResult,
} from "../platform-adapter";

// Real Bluesky integration via the AT Protocol. Connects with a handle + app
// password (created by the user in Bluesky settings), stores the session, and
// publishes text posts. No scraping, no login automation.
@Injectable()
export class BlueskyAdapter implements PlatformAdapter {
  readonly key = "bluesky";
  readonly maxImages = 4;
  private readonly service = "https://bsky.social";
  private readonly logger = new Logger("BlueskyAdapter");

  async connect(input: ConnectInput): Promise<ConnectionResult> {
    const agent = new AtpAgent({ service: this.service });
    await agent.login({ identifier: input.handle, password: input.appPassword });

    const session = agent.session;
    if (!session) throw new Error("Failed to start a Bluesky session");

    let displayName: string | undefined;
    let avatarUrl: string | undefined;
    let handle = session.handle;
    try {
      const profile = await agent.getProfile({ actor: session.did });
      displayName = profile.data.displayName;
      avatarUrl = profile.data.avatar;
      handle = profile.data.handle;
    } catch (err) {
      this.logger.warn(`Could not fetch Bluesky profile: ${String(err)}`);
    }

    return {
      externalId: session.did,
      displayName,
      handle,
      avatarUrl,
      credentials: JSON.stringify(session),
    };
  }

  // Resume a session, capturing any rotation. AT Protocol rotates the refresh
  // token on each refresh, so we persist the latest session back to storage.
  private async resumeWithCapture(ref: ConnectionRef): Promise<{
    agent: AtpAgent;
    refreshed: () => string | null;
  }> {
    const original = JSON.parse(ref.credentials) as AtpSessionData;
    let latest: AtpSessionData = original;
    const agent = new AtpAgent({
      service: this.service,
      persistSession: (_evt, session) => {
        if (session) latest = session;
      },
    });
    await agent.resumeSession(original);
    const refreshed = () =>
      latest.accessJwt !== original.accessJwt ||
      latest.refreshJwt !== original.refreshJwt
        ? JSON.stringify(latest)
        : null;
    return { agent, refreshed };
  }

  async verify(ref: ConnectionRef): Promise<boolean> {
    return (await this.reverify(ref)).ok;
  }

  async reverify(ref: ConnectionRef): Promise<ReverifyResult> {
    try {
      const { refreshed } = await this.resumeWithCapture(ref);
      return { ok: true, credentials: refreshed() };
    } catch {
      return { ok: false, credentials: null };
    }
  }

  async publish(
    ref: ConnectionRef,
    payload: PublishPayload,
  ): Promise<PublishResult> {
    try {
      const { agent, refreshed } = await this.resumeWithCapture(ref);

      // Bluesky embeds up to 4 images. Upload each as a blob, then embed.
      const images = (payload.media ?? [])
        .filter((m) => m.mimeType.startsWith("image/"))
        .slice(0, 4);

      let embed: Record<string, unknown> | undefined;
      if (images.length > 0) {
        const uploaded = [];
        for (const img of images) {
          const res = await agent.uploadBlob(img.bytes, { encoding: img.mimeType });
          uploaded.push({ alt: img.alt ?? "", image: res.data.blob });
        }
        embed = { $type: "app.bsky.embed.images", images: uploaded };
      }

      const record: Record<string, unknown> = { text: payload.text };
      if (embed) record.embed = embed;
      // Cast: the embed union is structurally correct but tedious to type here.
      const res = await agent.post(record as Parameters<AtpAgent["post"]>[0]);
      // Persist a rotated session when one happened during this publish.
      return {
        status: "PUBLISHED",
        externalId: res.uri,
        credentials: refreshed() ?? undefined,
      };
    } catch (err) {
      return {
        status: "FAILED",
        error: err instanceof Error ? err.message : "Erro ao publicar no Bluesky",
      };
    }
  }

  // ── Messaging (Bluesky Chat via proxy) ─────────────────────────────────────
  // Requires the app password to have DM access enabled in Bluesky settings.

  private async chatAgent(ref: ConnectionRef) {
    const { agent, refreshed } = await this.resumeWithCapture(ref);
    const did = agent.session?.did ?? ref.externalId;
    // Proxy chat calls to the Bluesky chat service.
    const proxied = agent.withProxy("bsky_chat", "did:web:api.bsky.chat");
    return { proxied, did, refreshed };
  }

  async fetchConversations(ref: ConnectionRef): Promise<FetchConversationsResult> {
    const { proxied, did, refreshed } = await this.chatAgent(ref);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const chat = (proxied as any).chat.bsky.convo;
    const convosRes = await chat.listConvos({});
    const result: InboundConversation[] = [];

    for (const convo of convosRes.data.convos ?? []) {
      const other =
        convo.members?.find((m: { did: string }) => m.did !== did) ??
        convo.members?.[0];
      const msgsRes = await chat.getMessages({ convoId: convo.id, limit: 50 });
      const messages = (msgsRes.data.messages ?? [])
        .filter((m: unknown) => m && typeof m === "object" && "text" in m)
        .map((m: { id: string; text: string; sentAt: string; sender: { did: string } }) => ({
          externalMessageId: m.id,
          direction: (m.sender.did === did ? "OUTBOUND" : "INBOUND") as
            | "INBOUND"
            | "OUTBOUND",
          body: m.text,
          sentAt: new Date(m.sentAt),
        }))
        .reverse(); // getMessages returns newest-first

      result.push({
        externalId: convo.id,
        contactName: other?.displayName,
        contactHandle: other?.handle,
        contactAvatarUrl: other?.avatar,
        lastMessageAt: messages.at(-1)?.sentAt,
        messages,
      });
    }
    return { conversations: result, credentials: refreshed() ?? undefined };
  }

  async sendMessage(
    ref: ConnectionRef,
    msg: OutboundMessage,
  ): Promise<SendMessageResult> {
    const { proxied, refreshed } = await this.chatAgent(ref);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const chat = (proxied as any).chat.bsky.convo;
    const res = await chat.sendMessage({
      convoId: msg.conversationExternalId,
      message: { text: msg.text },
    });
    return {
      externalMessageId: res.data.id,
      sentAt: new Date(res.data.sentAt),
      credentials: refreshed() ?? undefined,
    };
  }
}
