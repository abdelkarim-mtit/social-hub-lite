import { Injectable } from "@nestjs/common";
import type {
  ConnectInput,
  ConnectionRef,
  ConnectionResult,
  FetchConversationsResult,
  InboundConversation,
  InboundMessage,
  OutboundMessage,
  PlatformAdapter,
  PublishPayload,
  PublishResult,
  SendMessageResult,
} from "../platform-adapter";

// A Mastodon direct-message conversation + the status it last touched.
interface MastoAccount {
  id: string;
  acct: string;
  display_name?: string;
  avatar?: string;
}
interface MastoStatus {
  id: string;
  content: string;
  created_at: string;
  account: MastoAccount;
}
interface MastoConversation {
  id: string;
  accounts?: MastoAccount[];
  last_status?: MastoStatus;
}

// Strip HTML tags Mastodon wraps around status content.
const stripHtml = (html: string): string =>
  html
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/p>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .trim();

interface MastodonCreds {
  instanceUrl: string;
  accessToken: string;
}

// Mastodon integration via the public REST API and a user access token (created
// in the user's instance: Preferences → Development → New application, scopes
// read+write). No App Review. `handle` carries the instance, `appPassword` the token.
@Injectable()
export class MastodonAdapter implements PlatformAdapter {
  readonly key: string = "mastodon";
  readonly maxImages = 4;

  private normalizeInstance(input: string): string {
    let url = input.trim().replace(/\/+$/, "");
    if (!/^https?:\/\//.test(url)) url = `https://${url}`;
    return url;
  }

  private creds(ref: ConnectionRef): MastodonCreds {
    return JSON.parse(ref.credentials) as MastodonCreds;
  }

  async connect(input: ConnectInput): Promise<ConnectionResult> {
    const instanceUrl = this.normalizeInstance(input.handle);
    const accessToken = input.appPassword.trim();

    const res = await fetch(`${instanceUrl}/api/v1/accounts/verify_credentials`, {
      headers: { authorization: `Bearer ${accessToken}` },
    });
    if (!res.ok) {
      throw new Error(
        res.status === 401
          ? "Invalid token"
          : `Falha ao verificar a conta (HTTP ${res.status})`,
      );
    }
    const account = (await res.json()) as {
      id: string;
      username: string;
      acct: string;
      display_name?: string;
      avatar?: string;
    };

    return {
      externalId: account.id,
      handle: account.acct ?? account.username,
      displayName: account.display_name || account.username,
      avatarUrl: account.avatar,
      credentials: JSON.stringify({ instanceUrl, accessToken }),
    };
  }

  async verify(ref: ConnectionRef): Promise<boolean> {
    try {
      const { instanceUrl, accessToken } = this.creds(ref);
      const res = await fetch(`${instanceUrl}/api/v1/accounts/verify_credentials`, {
        headers: { authorization: `Bearer ${accessToken}` },
      });
      return res.ok;
    } catch {
      return false;
    }
  }

  async publish(
    ref: ConnectionRef,
    payload: PublishPayload,
  ): Promise<PublishResult> {
    try {
      const { instanceUrl, accessToken } = this.creds(ref);

      // Upload images first (Mastodon allows up to 4).
      const mediaIds: string[] = [];
      for (const img of (payload.media ?? [])
        .filter((m) => m.mimeType.startsWith("image/"))
        .slice(0, 4)) {
        const form = new FormData();
        form.append("file", new Blob([img.bytes], { type: img.mimeType }), "upload");
        if (img.alt) form.append("description", img.alt);
        const up = await fetch(`${instanceUrl}/api/v2/media`, {
          method: "POST",
          headers: { authorization: `Bearer ${accessToken}` },
          body: form,
        });
        if (!up.ok) throw new Error(`Falha no upload de mídia (HTTP ${up.status})`);
        const media = (await up.json()) as { id: string };
        mediaIds.push(media.id);
      }

      const res = await fetch(`${instanceUrl}/api/v1/statuses`, {
        method: "POST",
        headers: {
          authorization: `Bearer ${accessToken}`,
          "content-type": "application/json",
        },
        body: JSON.stringify({
          status: payload.text,
          ...(mediaIds.length ? { media_ids: mediaIds } : {}),
        }),
      });
      if (!res.ok) {
        return { status: "FAILED", error: `Erro ao publicar (HTTP ${res.status})` };
      }
      const status = (await res.json()) as { id: string; url?: string };
      return { status: "PUBLISHED", externalId: status.url ?? status.id };
    } catch (err) {
      return {
        status: "FAILED",
        error: err instanceof Error ? err.message : "Erro ao publicar no Mastodon",
      };
    }
  }

  // ── Messaging (Mastodon direct messages) ──────────────────────────────────
  // DMs are "direct"-visibility statuses grouped by /api/v1/conversations.

  async fetchConversations(ref: ConnectionRef): Promise<FetchConversationsResult> {
    const { instanceUrl, accessToken } = this.creds(ref);
    const selfId = ref.externalId;
    const headers = { authorization: `Bearer ${accessToken}` };

    const res = await fetch(`${instanceUrl}/api/v1/conversations?limit=40`, { headers });
    if (!res.ok) {
      throw new Error(`Failed to fetch conversations (HTTP ${res.status})`);
    }
    const convos = (await res.json()) as MastoConversation[];

    const result: InboundConversation[] = [];
    for (const convo of convos) {
      if (!convo.last_status) continue;
      const other =
        convo.accounts?.find((a) => a.id !== selfId) ?? convo.accounts?.[0];

      // Build the thread from the last status and its ancestors.
      let statuses: MastoStatus[] = [convo.last_status];
      try {
        const ctxRes = await fetch(
          `${instanceUrl}/api/v1/statuses/${convo.last_status.id}/context`,
          { headers },
        );
        if (ctxRes.ok) {
          const ctx = (await ctxRes.json()) as { ancestors?: MastoStatus[] };
          statuses = [...(ctx.ancestors ?? []), convo.last_status];
        }
      } catch {
        /* keep just the last status */
      }

      const messages: InboundMessage[] = statuses.map((s) => ({
        externalMessageId: s.id,
        direction: s.account.id === selfId ? "OUTBOUND" : "INBOUND",
        body: stripHtml(s.content),
        sentAt: new Date(s.created_at),
      }));

      result.push({
        externalId: convo.id,
        contactName: other?.display_name || other?.acct,
        contactHandle: other?.acct,
        contactAvatarUrl: other?.avatar,
        lastMessageAt: messages.at(-1)?.sentAt,
        messages,
      });
    }
    return { conversations: result };
  }

  async sendMessage(
    ref: ConnectionRef,
    msg: OutboundMessage,
  ): Promise<SendMessageResult> {
    const { instanceUrl, accessToken } = this.creds(ref);
    const headers = { authorization: `Bearer ${accessToken}` };

    // Re-read the conversation to get the status to reply to and the recipient.
    const res = await fetch(`${instanceUrl}/api/v1/conversations?limit=40`, { headers });
    const convos = (await res.json()) as MastoConversation[];
    const convo = convos.find((c) => c.id === msg.conversationExternalId);
    if (!convo?.last_status) throw new Error("Conversation not found");
    const other =
      convo.accounts?.find((a) => a.id !== ref.externalId) ?? convo.accounts?.[0];
    const mention = other?.acct ? `@${other.acct} ` : "";

    const post = await fetch(`${instanceUrl}/api/v1/statuses`, {
      method: "POST",
      headers: { ...headers, "content-type": "application/json" },
      body: JSON.stringify({
        status: `${mention}${msg.text}`,
        visibility: "direct",
        in_reply_to_id: convo.last_status.id,
      }),
    });
    if (!post.ok) throw new Error(`Failed to send (HTTP ${post.status})`);
    const status = (await post.json()) as { id: string; created_at: string };
    return { externalMessageId: status.id, sentAt: new Date(status.created_at) };
  }
}
