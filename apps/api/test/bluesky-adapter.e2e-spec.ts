import "../src/load-env";

// Mock the AT Protocol SDK so the adapter's logic runs without the network.
// resumeSession emits a rotated session via persistSession so the self-heal
// credential-capture path is exercised too.
jest.mock("@atproto/api", () => {
  const proxy = {
    chat: {
      bsky: {
        convo: {
          listConvos: async () => ({
            data: {
              convos: [
                { id: "c1", members: [{ did: "other", handle: "x", displayName: "X" }] },
              ],
            },
          }),
          getMessages: async () => ({
            data: {
              messages: [
                { id: "m1", text: "oi", sentAt: new Date().toISOString(), sender: { did: "other" } },
              ],
            },
          }),
          sendMessage: async () => ({ data: { id: "out1", sentAt: new Date().toISOString() } }),
        },
      },
    },
  };
  class AtpAgent {
    service: string;
    persistSession?: (evt: string, s: unknown) => void;
    session?: Record<string, unknown>;
    constructor(opts: { service: string; persistSession?: (evt: string, s: unknown) => void }) {
      this.service = opts.service;
      this.persistSession = opts.persistSession;
    }
    async login({ identifier }: { identifier: string }) {
      this.session = { did: "did:fake", handle: identifier, accessJwt: "a", refreshJwt: "r" };
    }
    async resumeSession(s: Record<string, unknown>) {
      const rotated = { ...s, accessJwt: "new-access", refreshJwt: "new-refresh" };
      this.persistSession?.("update", rotated);
      this.session = rotated;
    }
    async getProfile() {
      return { data: { displayName: "Me", avatar: "http://a", handle: "me.bsky.social" } };
    }
    async uploadBlob() {
      return { data: { blob: { $type: "blob" } } };
    }
    async post() {
      return { uri: "at://did:fake/post/1" };
    }
    withProxy() {
      return proxy;
    }
  }
  return { AtpAgent };
});

import { BlueskyAdapter } from "../src/integrations/adapters/bluesky.adapter";

const refOf = (creds: object) => ({
  externalId: "did:fake",
  credentials: JSON.stringify(creds),
});
const session = { did: "did:fake", handle: "me.bsky.social", accessJwt: "a", refreshJwt: "r" };

describe("BlueskyAdapter (mocked AT Protocol)", () => {
  const adapter = new BlueskyAdapter();

  it("connects with handle + app password", async () => {
    const res = await adapter.connect({ handle: "me.bsky.social", appPassword: "pw" });
    expect(res.externalId).toBe("did:fake");
    expect(res.handle).toBe("me.bsky.social");
    expect(JSON.parse(res.credentials).accessJwt).toBe("a");
  });

  it("verifies and reverifies, capturing the rotated session", async () => {
    expect(await adapter.verify(refOf(session))).toBe(true);
    const r = await adapter.reverify(refOf(session));
    expect(r.ok).toBe(true);
    expect(r.credentials).toContain("new-refresh"); // rotation persisted
  });

  it("publishes text and returns refreshed credentials", async () => {
    const out = await adapter.publish(refOf(session), { text: "olá" });
    expect(out.status).toBe("PUBLISHED");
    expect(out.externalId).toBe("at://did:fake/post/1");
    expect(out.credentials).toContain("new-access");
  });

  it("publishes with an image (uploads a blob)", async () => {
    const out = await adapter.publish(refOf(session), {
      text: "foto",
      media: [{ bytes: Buffer.from("x"), mimeType: "image/png" }],
    });
    expect(out.status).toBe("PUBLISHED");
  });

  it("fetches conversations and sends a message", async () => {
    const convos = await adapter.fetchConversations(refOf(session));
    expect(convos.conversations.length).toBe(1);
    expect(convos.conversations[0]!.messages[0]!.body).toBe("oi");

    const sent = await adapter.sendMessage(refOf(session), {
      conversationExternalId: "c1",
      text: "resposta",
    });
    expect(sent.externalMessageId).toBe("out1");
  });
});
