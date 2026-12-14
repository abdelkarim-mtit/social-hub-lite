import "../src/load-env";
import { HashnodeAdapter } from "../src/integrations/adapters/hashnode.adapter";

// Unit test for the Hashnode adapter with a mocked GraphQL fetch — no network.
describe("HashnodeAdapter (mocked fetch)", () => {
  const adapter = new HashnodeAdapter();
  const ref = {
    externalId: "u1",
    credentials: JSON.stringify({ token: "pat", publicationId: "pub1" }),
  };

  afterEach(() => jest.restoreAllMocks());

  function mockOnce(body: unknown, status = 200): void {
    jest
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(
        new Response(JSON.stringify(body), { status }) as unknown as Response,
      );
  }

  it("connects and stores the publication id", async () => {
    mockOnce({
      data: {
        me: {
          id: "u1",
          username: "me",
          profilePicture: "https://a/x.png",
          publications: { edges: [{ node: { id: "pub1" } }] },
        },
      },
    });
    const res = await adapter.connect({ handle: "", appPassword: "pat" });
    expect(res.externalId).toBe("u1");
    expect(JSON.parse(res.credentials)).toEqual({ token: "pat", publicationId: "pub1" });
  });

  it("throws when the account has no publication", async () => {
    mockOnce({ data: { me: { id: "u1", publications: { edges: [] } } } });
    await expect(adapter.connect({ handle: "", appPassword: "pat" })).rejects.toThrow(
      /No Hashnode publication/,
    );
  });

  it("throws on an invalid token (GraphQL errors)", async () => {
    mockOnce({ errors: [{ message: "Unauthorized" }] });
    await expect(adapter.connect({ handle: "", appPassword: "bad" })).rejects.toThrow(
      /Invalid Hashnode token/,
    );
  });

  it("verify returns true when me resolves", async () => {
    mockOnce({ data: { me: { id: "u1" } } });
    expect(await adapter.verify(ref)).toBe(true);
  });

  it("social publish() is unsupported (article platform)", async () => {
    const res = await adapter.publish(ref, { text: "hi" });
    expect(res.status).toBe("FAILED");
    expect(res.error).toContain("Articles tab");
  });

  it("publishes an article with mapped tags, canonical and publication id", async () => {
    const spy = jest
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            data: { publishPost: { post: { id: "p1", url: "https://x.hashnode.dev/p1" } } },
          }),
          { status: 200 },
        ) as unknown as Response,
      );
    const res = await adapter.publishArticle(ref, {
      title: "My article",
      bodyMarkdown: "# Hi",
      tags: ["Java Script", "web dev"],
      canonicalUrl: "https://mysite.com/post",
      published: true,
    });
    expect(res.status).toBe("PUBLISHED");
    expect(res.externalUrl).toBe("https://x.hashnode.dev/p1");
    const sent = JSON.parse(String(spy.mock.calls[0]?.[1]?.body));
    expect(sent.variables.input.publicationId).toBe("pub1");
    expect(sent.variables.input.contentMarkdown).toBe("# Hi");
    expect(sent.variables.input.originalArticleURL).toBe("https://mysite.com/post");
    expect(sent.variables.input.tags).toEqual([
      { slug: "java-script", name: "Java Script" },
      { slug: "web-dev", name: "web dev" },
    ]);
  });

  it("returns FAILED on a GraphQL error", async () => {
    mockOnce({ errors: [{ message: "Bad input" }] });
    const res = await adapter.publishArticle(ref, {
      title: "x",
      bodyMarkdown: "y",
      published: true,
    });
    expect(res.status).toBe("FAILED");
    expect(res.error).toContain("Bad input");
  });
});
