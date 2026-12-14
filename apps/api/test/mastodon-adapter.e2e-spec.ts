import "../src/load-env";
import { MastodonAdapter } from "../src/integrations/adapters/mastodon.adapter";

// Unit test for the Mastodon adapter with a mocked fetch — no real network.
describe("MastodonAdapter (mocked fetch)", () => {
  const adapter = new MastodonAdapter();
  const ref = {
    externalId: "1",
    credentials: JSON.stringify({
      instanceUrl: "https://mastodon.social",
      accessToken: "tok",
    }),
  };

  afterEach(() => jest.restoreAllMocks());

  function mockFetchOnce(body: unknown, status = 200): void {
    jest
      .spyOn(globalThis, "fetch")
      .mockResolvedValue(
        new Response(JSON.stringify(body), { status }) as unknown as Response,
      );
  }

  it("connects and normalizes the instance URL", async () => {
    mockFetchOnce({
      id: "42",
      username: "me",
      acct: "me",
      display_name: "Me",
      avatar: "https://a/avatar.png",
    });
    const res = await adapter.connect({ handle: "mastodon.social", appPassword: "tok" });
    expect(res.externalId).toBe("42");
    expect(res.handle).toBe("me");
    expect(JSON.parse(res.credentials).instanceUrl).toBe("https://mastodon.social");
  });

  it("publishes a status (PUBLISHED with external id)", async () => {
    mockFetchOnce({ id: "99", url: "https://mastodon.social/@me/99" });
    const res = await adapter.publish(ref, { text: "olá, fediverso" });
    expect(res.status).toBe("PUBLISHED");
    expect(res.externalId).toContain("99");
  });

  it("returns FAILED on an API error", async () => {
    mockFetchOnce({ error: "unprocessable" }, 422);
    const res = await adapter.publish(ref, { text: "x" });
    expect(res.status).toBe("FAILED");
  });

  it("fetches direct-message conversations", async () => {
    jest
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify([
            {
              id: "c1",
              accounts: [{ id: "2", acct: "other@m", display_name: "Other" }],
              last_status: {
                id: "s1",
                content: "<p>oi, tudo?</p>",
                created_at: "2026-01-01T00:00:00Z",
                account: { id: "2", acct: "other@m" },
              },
            },
          ]),
        ),
      )
      .mockResolvedValueOnce(new Response(JSON.stringify({ ancestors: [] })));
    const out = await adapter.fetchConversations(ref);
    expect(out.conversations.length).toBe(1);
    expect(out.conversations[0]!.contactHandle).toBe("other@m");
    expect(out.conversations[0]!.messages[0]!.body).toBe("oi, tudo?");
    expect(out.conversations[0]!.messages[0]!.direction).toBe("INBOUND");
  });

  it("replies to a conversation as a direct message", async () => {
    const spy = jest
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify([
            {
              id: "c1",
              accounts: [{ id: "2", acct: "other@m" }],
              last_status: { id: "s1", content: "", created_at: "", account: { id: "2" } },
            },
          ]),
        ),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ id: "s2", created_at: "2026-01-01T00:00:00Z" })),
      );
    const out = await adapter.sendMessage(ref, {
      conversationExternalId: "c1",
      text: "claro!",
    });
    expect(out.externalMessageId).toBe("s2");
    const body = JSON.parse(String(spy.mock.calls[1]?.[1]?.body));
    expect(body.visibility).toBe("direct");
    expect(body.status).toContain("@other@m");
    expect(body.in_reply_to_id).toBe("s1");
  });
});
