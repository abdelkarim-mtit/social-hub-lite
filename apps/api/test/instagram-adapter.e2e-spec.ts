import "../src/load-env";
import { InstagramAdapter } from "../src/integrations/adapters/instagram.adapter";

const ref = (creds: object) => ({
  externalId: "x",
  credentials: JSON.stringify(creds),
});

describe("Instagram adapter", () => {
  const instagram = new InstagramAdapter();
  const snapshot = { ...process.env };

  afterEach(() => {
    jest.restoreAllMocks();
    process.env = { ...snapshot };
  });

  it("connects by resolving the IG account from a pasted token", async () => {
    jest.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(
        JSON.stringify({
          data: [{ instagram_business_account: { id: "ig99", username: "minha_ig" } }],
        }),
        { status: 200 },
      ),
    );
    const res = await instagram.connect({ handle: "", appPassword: "tok" });
    expect(res.externalId).toBe("ig99");
    expect(JSON.parse(res.credentials).accessToken).toBe("tok");
  });

  it("connects a Creator account via Instagram Login (no Page)", async () => {
    jest
      .spyOn(globalThis, "fetch")
      // 1) Business/Page lookup → no linked IG account.
      .mockResolvedValueOnce(new Response(JSON.stringify({ data: [] }), { status: 200 }))
      // 2) Instagram Login (graph.instagram.com) → resolves the Creator account.
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ user_id: "igc1", username: "creator" }), {
          status: 200,
        }),
      );
    const res = await instagram.connect({ handle: "", appPassword: "igtok" });
    expect(res.externalId).toBe("igc1");
    expect(JSON.parse(res.credentials).api).toBe("instagram");
  });

  it("connect throws when no IG Business account resolves", async () => {
    jest
      .spyOn(globalThis, "fetch")
      .mockResolvedValue(new Response(JSON.stringify({ data: [] }), { status: 200 }));
    await expect(
      instagram.connect({ handle: "", appPassword: "tok" }),
    ).rejects.toThrow();
  });

  it("refuses a post with no image", async () => {
    const out = await instagram.publish(ref({ igUserId: "ig99", accessToken: "ptok" }), {
      text: "só texto",
    });
    expect(out.status).toBe("FAILED");
    expect(out.error).toContain("image");
  });

  it("refuses an image post without a public URL", async () => {
    const out = await instagram.publish(ref({ igUserId: "ig99", accessToken: "ptok" }), {
      text: "foto",
      media: [{ bytes: Buffer.from("x"), mimeType: "image/png" }],
    });
    expect(out.status).toBe("FAILED");
    expect(out.error).toContain("public image URL");
  });

  it("publishes an image via the container flow when a public URL is present", async () => {
    jest
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(new Response(JSON.stringify({ id: "cont1" }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ id: "igpost1" }), { status: 200 }));
    const out = await instagram.publish(ref({ igUserId: "ig99", accessToken: "ptok" }), {
      text: "foto",
      media: [
        { bytes: Buffer.from("x"), mimeType: "image/png", url: "https://pub/img.png" },
      ],
    });
    expect(out.status).toBe("PUBLISHED");
    expect(out.externalId).toBe("igpost1");
  });

  describe("token renewal", () => {
    const DAY = 24 * 60 * 60 * 1000;
    const creds = { igUserId: "ig1", accessToken: "old", api: "instagram" };
    const healthy = () => new Response(JSON.stringify({ id: "ig1" }));

    it("renews an Instagram Login token once it is a week old", async () => {
      const spy = jest
        .spyOn(globalThis, "fetch")
        .mockResolvedValueOnce(healthy())
        .mockResolvedValueOnce(new Response(JSON.stringify({ access_token: "new" })));
      const out = await instagram.reverify(ref({ ...creds, refreshedAt: Date.now() - 8 * DAY }));
      expect(out.ok).toBe(true);
      expect(String(spy.mock.calls[1]?.[0])).toContain("grant_type=ig_refresh_token");
      const saved = JSON.parse(out.credentials!);
      expect(saved).toMatchObject({ igUserId: "ig1", accessToken: "new", api: "instagram" });
      expect(Date.now() - saved.refreshedAt).toBeLessThan(DAY);
    });

    it.each([
      ["a recently renewed token", { ...creds, refreshedAt: Date.now() }],
      ["a Page-linked account", { ...creds, api: "facebook" }],
    ])("does not renew %s", async (_name, stored) => {
      const spy = jest.spyOn(globalThis, "fetch").mockResolvedValueOnce(healthy());
      await expect(instagram.reverify(ref(stored))).resolves.toEqual({
        ok: true,
        credentials: null,
      });
      expect(spy).toHaveBeenCalledTimes(1);
    });

    it("stays healthy when the renewal fails but the token still works", async () => {
      jest
        .spyOn(globalThis, "fetch")
        .mockResolvedValueOnce(healthy())
        .mockResolvedValueOnce(new Response("{}", { status: 400 }));
      await expect(instagram.reverify(ref(creds))).resolves.toEqual({
        ok: true,
        credentials: null,
      });
    });

    it("reports an expired token", async () => {
      jest
        .spyOn(globalThis, "fetch")
        .mockResolvedValueOnce(new Response("{}", { status: 401 }));
      await expect(instagram.reverify(ref(creds))).resolves.toEqual({
        ok: false,
        credentials: null,
      });
    });
  });
});
