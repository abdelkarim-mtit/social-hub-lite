import "../src/load-env";
import { DestinationRequiredError } from "../src/integrations/platform-adapter";
import { MetaAdapter } from "../src/integrations/adapters/meta.adapter";

describe("MetaAdapter (token-paste)", () => {
  const adapter = new MetaAdapter();

  afterEach(() => jest.restoreAllMocks());

  it("connects with a User token and resolves managed Pages", async () => {
    jest.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(
        JSON.stringify({
          data: [{ id: "p1", name: "Minha Página", access_token: "pagetok" }],
        }),
        { status: 200 },
      ),
    );
    const res = await adapter.connect({ handle: "", appPassword: "usertok" });
    expect(res.externalId).toBe("p1");
    const creds = JSON.parse(res.credentials);
    expect(creds.pages[0]).toMatchObject({ id: "p1", token: "pagetok" });
    // The User token reaches every Page, so it must not be stored.
    expect(res.credentials).not.toContain("usertok");
  });

  describe("with several Pages", () => {
    // Two result pages, to prove that Pages beyond the first one are offered.
    const mockPages = () =>
      jest
        .spyOn(globalThis, "fetch")
        .mockResolvedValueOnce(
          new Response(
            JSON.stringify({
              data: [{ id: "p1", name: "Client A", access_token: "tokA" }],
              paging: { next: "https://graph.facebook.com/next" },
            }),
          ),
        )
        .mockResolvedValueOnce(
          new Response(
            JSON.stringify({ data: [{ id: "p2", name: "Client B", access_token: "tokB" }] }),
          ),
        );

    it("asks for a choice without leaking the Page tokens", async () => {
      mockPages();
      const err = await adapter
        .connect({ handle: "", appPassword: "usertok" })
        .catch((e: unknown) => e);
      expect(err).toBeInstanceOf(DestinationRequiredError);
      expect((err as DestinationRequiredError).destinations).toEqual([
        { id: "p1", name: "Client A" },
        { id: "p2", name: "Client B" },
      ]);
    });

    it("binds the connection to the chosen Page only", async () => {
      mockPages();
      const res = await adapter.connect({
        handle: "",
        appPassword: "usertok",
        destinationId: "p2",
      });
      expect(res.externalId).toBe("p2");
      expect(res.displayName).toBe("Client B");
      expect(JSON.parse(res.credentials).pages).toEqual([
        { id: "p2", name: "Client B", token: "tokB" },
      ]);
    });

    it("rejects a Page the token does not manage", async () => {
      mockPages();
      await expect(
        adapter.connect({ handle: "", appPassword: "usertok", destinationId: "p9" }),
      ).rejects.toThrow("not available");
    });

    it("refuses to publish or verify an ambiguous legacy connection", async () => {
      const spy = jest.spyOn(globalThis, "fetch");
      const ref = {
        externalId: "p1",
        credentials: JSON.stringify({
          userToken: "u",
          pages: [
            { id: "p1", name: "Client A", token: "tokA" },
            { id: "p2", name: "Client B", token: "tokB" },
          ],
        }),
      };
      const out = await adapter.publish(ref, { text: "x" });
      expect(out.status).toBe("FAILED");
      expect(out.error).toContain("Reconnect");
      await expect(adapter.verify(ref)).resolves.toBe(false);
      expect(spy).not.toHaveBeenCalled();
    });
  });

  it("connects with a single Page token (fallback to /me)", async () => {
    jest
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(new Response(JSON.stringify({ data: [] }), { status: 200 }))
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ id: "pageX", name: "Página X" }), { status: 200 }),
      );
    const res = await adapter.connect({ handle: "", appPassword: "pagetok" });
    expect(res.externalId).toBe("pageX");
    const creds = JSON.parse(res.credentials);
    expect(creds.pages[0]).toMatchObject({ id: "pageX", token: "pagetok" });
  });

  it("connect throws on an invalid token", async () => {
    jest
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(new Response("", { status: 400 }))
      .mockResolvedValueOnce(new Response("", { status: 401 }));
    await expect(
      adapter.connect({ handle: "", appPassword: "bad" }),
    ).rejects.toThrow();
  });

  it("publishes to the connected Page", async () => {
    jest
      .spyOn(globalThis, "fetch")
      .mockResolvedValue(
        new Response(JSON.stringify({ id: "p1_99" }), { status: 200 }) as unknown as Response,
      );
    const ref = {
      externalId: "42",
      credentials: JSON.stringify({
        userToken: "u",
        pages: [{ id: "p1", name: "Página", token: "pagetok" }],
      }),
    };
    const res = await adapter.publish(ref, { text: "olá página" });
    expect(res.status).toBe("PUBLISHED");
    expect(res.externalId).toBe("p1_99");
  });

  it("fails publishing when there is no Page", async () => {
    const ref = {
      externalId: "42",
      credentials: JSON.stringify({ userToken: "u", pages: [] }),
    };
    const res = await adapter.publish(ref, { text: "x" });
    expect(res.status).toBe("FAILED");
  });

  describe("long-lived token exchange", () => {
    const snapshot = { ...process.env };
    beforeEach(() => {
      process.env.META_APP_ID = "app";
      process.env.META_APP_SECRET = "secret";
    });
    afterEach(() => {
      process.env = { ...snapshot };
    });
    const pages = () =>
      new Response(JSON.stringify({ data: [{ id: "p1", name: "P", access_token: "pt" }] }));

    it("lists the Pages with the long-lived token", async () => {
      const spy = jest
        .spyOn(globalThis, "fetch")
        .mockResolvedValueOnce(new Response(JSON.stringify({ access_token: "longtok" })))
        .mockResolvedValueOnce(pages());
      await adapter.connect({ handle: "", appPassword: "shorttok" });
      const exchange = new URL(String(spy.mock.calls[0]?.[0]));
      expect(exchange.pathname).toContain("/oauth/access_token");
      expect(exchange.searchParams.get("fb_exchange_token")).toBe("shorttok");
      expect(String(spy.mock.calls[1]?.[0])).toContain("access_token=longtok");
    });

    it("falls back to the pasted token when Meta refuses the exchange", async () => {
      const spy = jest
        .spyOn(globalThis, "fetch")
        .mockResolvedValueOnce(new Response(JSON.stringify({ error: {} }), { status: 400 }))
        .mockResolvedValueOnce(pages());
      await adapter.connect({ handle: "", appPassword: "shorttok" });
      expect(String(spy.mock.calls[1]?.[0])).toContain("access_token=shorttok");
    });
  });
});
