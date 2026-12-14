import "../src/load-env";
import { DevToAdapter } from "../src/integrations/adapters/devto.adapter";

// Unit test for the dev.to adapter with a mocked fetch — no real network.
describe("DevToAdapter (mocked fetch)", () => {
  const adapter = new DevToAdapter();
  const ref = { externalId: "1", credentials: JSON.stringify({ apiKey: "key" }) };

  afterEach(() => jest.restoreAllMocks());

  function mockOnce(body: unknown, status = 200): void {
    jest
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(
        new Response(JSON.stringify(body), { status }) as unknown as Response,
      );
  }

  it("connects by validating the API key", async () => {
    mockOnce({ id: 42, username: "dev", name: "Dev One", profile_image: "https://a/x.png" });
    const res = await adapter.connect({ handle: "", appPassword: "key" });
    expect(res.externalId).toBe("42");
    expect(res.handle).toBe("dev");
    expect(JSON.parse(res.credentials).apiKey).toBe("key");
  });

  it("throws on an invalid key", async () => {
    mockOnce({ error: "unauthorized" }, 401);
    await expect(adapter.connect({ handle: "", appPassword: "bad" })).rejects.toThrow(
      /Invalid dev.to API key/,
    );
  });

  it("verify returns true on 200", async () => {
    mockOnce({ id: 42 });
    expect(await adapter.verify(ref)).toBe(true);
  });

  it("social publish() is unsupported (article platform)", async () => {
    const res = await adapter.publish(ref, { text: "hi" });
    expect(res.status).toBe("FAILED");
    expect(res.error).toContain("Articles tab");
  });

  it("publishes an article and normalizes tags (max 4, lowercase alphanumeric)", async () => {
    const spy = jest
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({ id: 99, url: "https://dev.to/dev/my-article-99" }),
          { status: 201 },
        ) as unknown as Response,
      );
    const res = await adapter.publishArticle(ref, {
      title: "My article",
      bodyMarkdown: "# Hello",
      tags: ["Java Script", "web-dev", "AI", "Node.js", "fifth"],
      canonicalUrl: "https://mysite.com/post",
      published: true,
    });
    expect(res.status).toBe("PUBLISHED");
    expect(res.externalId).toBe("99");
    expect(res.externalUrl).toBe("https://dev.to/dev/my-article-99");
    const sent = JSON.parse(String(spy.mock.calls[0]?.[1]?.body));
    expect(sent.article.tags).toEqual(["javascript", "webdev", "ai", "nodejs"]);
    expect(sent.article.canonical_url).toBe("https://mysite.com/post");
    expect(sent.article.published).toBe(true);
  });

  it("returns FAILED on an API error", async () => {
    mockOnce({ error: "unprocessable" }, 422);
    const res = await adapter.publishArticle(ref, {
      title: "x",
      bodyMarkdown: "y",
      published: true,
    });
    expect(res.status).toBe("FAILED");
    expect(res.error).toContain("HTTP 422");
  });
});
