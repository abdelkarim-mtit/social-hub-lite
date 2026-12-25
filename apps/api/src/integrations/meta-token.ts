import { Logger } from "@nestjs/common";

const GRAPH = "https://graph.facebook.com/v21.0";
const logger = new Logger("MetaToken");

// Exchange a pasted Facebook token for a long-lived one: User tokens go from ~1h
// to ~60 days, and Page tokens derived from them have no fixed expiry. Needs the
// app that issued the token (META_APP_ID/META_APP_SECRET); without it, or when
// Meta refuses the exchange, the pasted token is used as is.
export async function toLongLivedToken(accessToken: string): Promise<string> {
  const appId = process.env.META_APP_ID;
  const appSecret = process.env.META_APP_SECRET;
  if (!appId || !appSecret) return accessToken;

  const query = new URLSearchParams({
    grant_type: "fb_exchange_token",
    client_id: appId,
    client_secret: appSecret,
    fb_exchange_token: accessToken,
  });
  try {
    const res = await fetch(`${GRAPH}/oauth/access_token?${query}`);
    const data = (await res.json()) as { access_token?: string };
    if (res.ok && data.access_token) return data.access_token;
    // Never log the response or URL: they may carry the token or the app secret.
    logger.warn(`Token exchange refused (HTTP ${res.status}); using the pasted token`);
  } catch {
    logger.warn("Token exchange unavailable; using the pasted token");
  }
  return accessToken;
}
