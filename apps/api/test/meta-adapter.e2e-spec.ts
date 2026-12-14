import "../src/load-env";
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

  it("publishes to the first Page", async () => {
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
});
