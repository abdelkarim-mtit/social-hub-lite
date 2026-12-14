import { Injectable } from "@nestjs/common";
import type {
  ConnectInput,
  ConnectionRef,
  ConnectionResult,
  PlatformAdapter,
  PublishPayload,
  PublishResult,
} from "../platform-adapter";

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

  // The user pastes an access token. We try the Business (Page) path first, then
  // the Instagram-Login (Creator) path, then the handle as an explicit IG id.
  async connect(input: ConnectInput): Promise<ConnectionResult> {
    const accessToken = input.appPassword.trim();

    let ig: { id: string; username?: string } | undefined;
    let api: "facebook" | "instagram" = "facebook";

    // 1) Business account linked to a Facebook Page.
    const pagesRes = await fetch(
      `${GRAPH}/me/accounts?fields=instagram_business_account{id,username}&access_token=${accessToken}`,
    );
    if (pagesRes.ok) {
      const pagesData = (await pagesRes.json()) as {
        data?: { instagram_business_account?: { id: string; username?: string } }[];
      };
      ig = (pagesData.data ?? [])
        .map((p) => p.instagram_business_account)
        .find((a): a is { id: string; username?: string } => Boolean(a?.id));
    }

    // 2) Creator/Business via Instagram Login (no Page) — graph.instagram.com.
    if (!ig) {
      const res = await fetch(
        `${IG_GRAPH}/me?fields=user_id,username&access_token=${accessToken}`,
      );
      if (res.ok) {
        const me = (await res.json()) as { user_id?: string; id?: string; username?: string };
        const id = me.user_id ?? me.id;
        if (id) {
          ig = { id, username: me.username };
          api = "instagram";
        }
      }
    }

    // 3) Fallback: the handle is an explicit IG user id (Business/Page path).
    if (!ig) {
      const id = input.handle.trim();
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
      } satisfies InstagramCreds),
    };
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
