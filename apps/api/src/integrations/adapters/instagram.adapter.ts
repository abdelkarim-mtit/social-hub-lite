import { Injectable } from "@nestjs/common";
import { toLongLivedToken } from "../meta-token";
import type {
  ConnectInput,
  ConnectionDestination,
  ConnectionRef,
  ConnectionResult,
  PlatformAdapter,
  PublishPayload,
  PublishResult,
  ReverifyResult,
} from "../platform-adapter";
import { selectDestination } from "../platform-adapter";

// Two publishing paths, chosen per account:
//  - "facebook": Business account linked to a Facebook Page (graph.facebook.com).
//  - "instagram": Creator/Business via Instagram Login, no Page (graph.instagram.com).
const GRAPH = "https://graph.facebook.com/v21.0";
const IG_GRAPH = "https://graph.instagram.com/v21.0";

interface InstagramCreds {
  igUserId: string;
  accessToken: string;
  username?: string;
  api?: "facebook" | "instagram"; // defaults to facebook for older connections
  refreshedAt?: number; // epoch ms of the last token renewal (Instagram Login only)
}

// Instagram Login tokens last 60 days and can be renewed once 24h old. Renewing
// weekly leaves plenty of retries before one expires.
const REFRESH_AFTER_MS = 7 * 24 * 60 * 60 * 1000;

interface LinkedAccount extends ConnectionDestination {
  username?: string;
}

const baseFor = (api: InstagramCreds["api"]): string =>
  api === "instagram" ? IG_GRAPH : GRAPH;

// Instagram via the Graph API with a pasted access token (no app credentials on
// our side). Supports BOTH a Business account linked to a Page AND a Creator
// account via Instagram Login (no Page needed). Publishing uses the two-step
// container flow and fetches the image by a public URL; Instagram requires an image.
@Injectable()
export class InstagramAdapter implements PlatformAdapter {
  readonly key = "meta_instagram";
  readonly maxImages = 1;

  // The user pastes an access token. We try the Business (Page) path first, then
  // the Instagram-Login (Creator) path, then the handle as an explicit IG id.
  async connect(input: ConnectInput): Promise<ConnectionResult> {
    const pastedToken = input.appPassword.trim();
    let accessToken = await toLongLivedToken(pastedToken);

    let ig: { id: string; username?: string } | undefined;
    let api: "facebook" | "instagram" = "facebook";

    // 1) Business accounts linked to the Facebook Pages this token manages.
    const accounts = await this.listLinkedAccounts(accessToken);
    const typed = input.handle.trim().replace(/^@/, "");
    if (accounts.length > 0) {
      const named = accounts.find(
        (a) => a.id === typed || a.username?.toLowerCase() === typed.toLowerCase(),
      );
      if (input.destinationId) {
        ig = selectDestination(accounts, input.destinationId);
      } else if (named) {
        ig = named;
      } else if (!/^\d+$/.test(typed)) {
        ig = selectDestination(accounts);
      }
      // Otherwise an explicit id outside the list: step 3 looks up exactly that one.
    }

    // 2) Creator/Business via Instagram Login (no Page) — graph.instagram.com.
    if (!ig && accounts.length === 0) {
      const res = await fetch(
        `${IG_GRAPH}/me?fields=user_id,username&access_token=${pastedToken}`,
      );
      if (res.ok) {
        const me = (await res.json()) as { user_id?: string; id?: string; username?: string };
        const id = me.user_id ?? me.id;
        if (id) {
          ig = { id, username: me.username };
          api = "instagram";
          accessToken = pastedToken;
        }
      }
    }

    // 3) Fallback: the handle is an explicit IG user id (Business/Page path).
    if (!ig) {
      const id = typed;
      if (id) {
        const res = await fetch(
          `${GRAPH}/${id}?fields=id,username&access_token=${accessToken}`,
        );
        if (res.ok) {
          const me = (await res.json()) as { id: string; username?: string };
          ig = { id: me.id, username: me.username };
        }
      }
    }

    if (!ig?.id) {
      throw new Error(
        "Could not resolve an Instagram account from this token. Check the " +
          "instagram_content_publish permission, or enter the account ID.",
      );
    }

    return {
      externalId: ig.id,
      displayName: ig.username ? `@${ig.username}` : ig.id,
      handle: ig.username,
      credentials: JSON.stringify({
        igUserId: ig.id,
        accessToken,
        username: ig.username,
        api,
        ...(api === "instagram" ? { refreshedAt: Date.now() } : {}),
      } satisfies InstagramCreds),
    };
  }

  private async listLinkedAccounts(accessToken: string): Promise<LinkedAccount[]> {
    const accounts: LinkedAccount[] = [];
    let isFirst = true;
    let url: string | undefined =
      `${GRAPH}/me/accounts?fields=instagram_business_account{id,username}&limit=100&access_token=${accessToken}`;
    while (url) {
      const res: Response = await fetch(url);
      if (!res.ok) {
        // Not a Facebook token: the caller tries the other paths. A failure midway
        // is different, since a partial list could hide the right account.
        if (isFirst) return [];
        throw new Error(`Could not list the Instagram accounts (HTTP ${res.status})`);
      }
      const body = (await res.json()) as {
        data?: { instagram_business_account?: { id: string; username?: string } }[];
        paging?: { next?: string };
      };
      for (const { instagram_business_account: account } of body.data ?? []) {
        if (account?.id) {
          accounts.push({
            id: account.id,
            username: account.username,
            name: account.username ? `@${account.username}` : account.id,
          });
        }
      }
      isFirst = false;
      url = body.paging?.next;
    }
    return accounts;
  }

  async verify(ref: ConnectionRef): Promise<boolean> {
    try {
      const { igUserId, accessToken, api } = JSON.parse(ref.credentials) as InstagramCreds;
      const res = await fetch(
        `${baseFor(api)}/${igUserId}?fields=id&access_token=${accessToken}`,
      );
      return res.ok;
    } catch {
      return false;
    }
  }

  // Health check that also renews Instagram Login tokens, so they don't expire
  // while the connection is in use. The Page path has no renewal endpoint.
  async reverify(ref: ConnectionRef): Promise<ReverifyResult> {
    if (!(await this.verify(ref))) return { ok: false, credentials: null };
    const creds = JSON.parse(ref.credentials) as InstagramCreds;
    const due = Date.now() - (creds.refreshedAt ?? 0) >= REFRESH_AFTER_MS;
    if (creds.api !== "instagram" || !due) return { ok: true, credentials: null };

    try {
      const query = new URLSearchParams({
        grant_type: "ig_refresh_token",
        access_token: creds.accessToken,
      });
      const res = await fetch(`https://graph.instagram.com/refresh_access_token?${query}`);
      const data = (await res.json()) as { access_token?: string };
      if (res.ok && data.access_token) {
        return {
          ok: true,
          credentials: JSON.stringify({
            ...creds,
            accessToken: data.access_token,
            refreshedAt: Date.now(),
          } satisfies InstagramCreds),
        };
      }
    } catch {
      // The current token was just verified; the next check tries again.
    }
    return { ok: true, credentials: null };
  }

  async publish(
    ref: ConnectionRef,
    payload: PublishPayload,
  ): Promise<PublishResult> {
    let creds: InstagramCreds;
    try {
      creds = JSON.parse(ref.credentials) as InstagramCreds;
    } catch {
      return { status: "FAILED", error: "Invalid credentials" };
    }
    const base = baseFor(creds.api);

    const image = (payload.media ?? []).find((m) => m.mimeType.startsWith("image/"));
    if (!image) {
      return { status: "FAILED", error: "Instagram requires an image in the post" };
    }
    // Instagram fetches the image by URL — bytes can't be uploaded directly.
    if (!image.url) {
      return {
        status: "FAILED",
        error: "Instagram requires a public image URL (set PUBLIC_MEDIA_BASE_URL)",
      };
    }

    try {
      // 1) Create the media container.
      const createRes = await fetch(`${base}/${creds.igUserId}/media`, {
        method: "POST",
        body: new URLSearchParams({
          image_url: image.url,
          ...(payload.text ? { caption: payload.text } : {}),
          access_token: creds.accessToken,
        }),
      });
      const created = (await createRes.json()) as {
        id?: string;
        error?: { message?: string };
      };
      if (!createRes.ok || !created.id) {
        return {
          status: "FAILED",
          error: created.error?.message ?? `Instagram error (HTTP ${createRes.status})`,
        };
      }

      // 2) Publish the container.
      const pubRes = await fetch(`${base}/${creds.igUserId}/media_publish`, {
        method: "POST",
        body: new URLSearchParams({
          creation_id: created.id,
          access_token: creds.accessToken,
        }),
      });
      const published = (await pubRes.json()) as {
        id?: string;
        error?: { message?: string };
      };
      if (!pubRes.ok || !published.id) {
        return {
          status: "FAILED",
          error: published.error?.message ?? `Publish failed (HTTP ${pubRes.status})`,
        };
      }
      return { status: "PUBLISHED", externalId: published.id };
    } catch (err) {
      return {
        status: "FAILED",
        error: err instanceof Error ? err.message : "Could not publish to Instagram",
      };
    }
  }
}
