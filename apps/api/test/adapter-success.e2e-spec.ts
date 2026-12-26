import "../src/load-env";
import { MastodonAdapter } from "../src/integrations/adapters/mastodon.adapter";
import { TelegramAdapter } from "../src/integrations/adapters/telegram.adapter";
import { MetaAdapter } from "../src/integrations/adapters/meta.adapter";
import { LinkedInAdapter } from "../src/integrations/adapters/linkedin.adapter";
import { PixelfedAdapter } from "../src/integrations/adapters/pixelfed.adapter";

const refOf = (creds: object) => ({ externalId: "x", credentials: JSON.stringify(creds) });
const ok = (body: object, status = 200) => new Response(JSON.stringify(body), { status });
const img = { bytes: Buffer.from("x"), mimeType: "image/png" };

describe("Adapter success + media paths", () => {
  afterEach(() => jest.restoreAllMocks());

  describe("Mastodon", () => {
    const mastodon = new MastodonAdapter();
    const ref = refOf({ instanceUrl: "https://mastodon.social", accessToken: "t" });

    it("verifies a session", async () => {
      jest.spyOn(globalThis, "fetch").mockResolvedValue(ok({ id: "1" }));
      expect(await mastodon.verify(ref)).toBe(true);
    });

    it("publishes text", async () => {
      jest.spyOn(globalThis, "fetch").mockResolvedValue(ok({ id: "1", url: "http://x" }));
      const out = await mastodon.publish(ref, { text: "olá" });
      expect(out.status).toBe("PUBLISHED");
      expect(out.externalId).toBe("http://x");
    });

    it("uploads media then publishes", async () => {
      jest
        .spyOn(globalThis, "fetch")
        .mockResolvedValueOnce(ok({ id: "media1" }))
        .mockResolvedValueOnce(ok({ id: "1", url: "http://x" }));
      const out = await mastodon.publish(ref, { text: "foto", media: [img] });
      expect(out.status).toBe("PUBLISHED");
    });

    it("connects with an instance + access token", async () => {
      jest.spyOn(globalThis, "fetch").mockResolvedValue(
        ok({ id: "42", username: "me", acct: "me", display_name: "Me", avatar: "http://a" }),
      );
      const res = await mastodon.connect({ handle: "mastodon.social", appPassword: "t" });
      expect(res.externalId).toBe("42");
      expect(JSON.parse(res.credentials).instanceUrl).toBe("https://mastodon.social");
    });
  });

  describe("Pixelfed (reuses Mastodon API)", () => {
    const pixelfed = new PixelfedAdapter();
    const ref = refOf({ instanceUrl: "https://pixelfed.social", accessToken: "t" });

    it("has the pixelfed key", () => {
      expect(pixelfed.key).toBe("pixelfed");
    });

    it("verifies and publishes an image", async () => {
      jest
        .spyOn(globalThis, "fetch")
        .mockResolvedValueOnce(ok({ id: "1" })) // verify
        .mockResolvedValueOnce(ok({ id: "m1" })) // media
        .mockResolvedValueOnce(ok({ id: "p1", url: "http://x" })); // status
      expect(await pixelfed.verify(ref)).toBe(true);
      const out = await pixelfed.publish(ref, { text: "foto", media: [img] });
      expect(out.status).toBe("PUBLISHED");
    });
  });

  describe("Telegram", () => {
    const telegram = new TelegramAdapter();
    const ref = refOf({ token: "t", chatId: "@c" });

    it("publishes a text message", async () => {
      jest.spyOn(globalThis, "fetch").mockResolvedValue(ok({ ok: true, result: { message_id: 5 } }));
      const out = await telegram.publish(ref, { text: "oi" });
      expect(out.status).toBe("PUBLISHED");
    });

    it("sends a photo when media is attached", async () => {
      const spy = jest
        .spyOn(globalThis, "fetch")
        .mockResolvedValue(ok({ ok: true, result: { message_id: 6 } }));
      const out = await telegram.publish(ref, { text: "foto", media: [img] });
      expect(out.status).toBe("PUBLISHED");
      expect(String(spy.mock.calls[0]?.[0])).toContain("sendPhoto");
    });
  });

  describe("Meta", () => {
    const meta = new MetaAdapter();
    const ref = refOf({ userToken: "t", pages: [{ id: "p1", name: "P", token: "pt" }] });

    it("publishes text to a Page feed", async () => {
      const spy = jest.spyOn(globalThis, "fetch").mockResolvedValue(ok({ id: "post1" }));
      const out = await meta.publish(ref, { text: "oi" });
      expect(out.status).toBe("PUBLISHED");
      expect(String(spy.mock.calls[0]?.[0])).toContain("/p1/feed");
    });

    it("publishes a photo to a Page", async () => {
      const spy = jest.spyOn(globalThis, "fetch").mockResolvedValue(ok({ id: "ph1", post_id: "p1_1" }));
      const out = await meta.publish(ref, { text: "foto", media: [img] });
      expect(out.status).toBe("PUBLISHED");
      expect(String(spy.mock.calls[0]?.[0])).toContain("/p1/photos");
    });

    it("publishes several photos as a single post", async () => {
      const spy = jest
        .spyOn(globalThis, "fetch")
        .mockResolvedValueOnce(ok({ id: "ph1" }))
        .mockResolvedValueOnce(ok({ id: "ph2" }))
        .mockResolvedValueOnce(ok({ id: "ph3" }))
        .mockResolvedValueOnce(ok({ id: "p1_7" }));
      const out = await meta.publish(ref, { text: "album", media: [img, img, img] });
      expect(out).toEqual({ status: "PUBLISHED", externalId: "p1_7" });

      // Photos are uploaded unpublished, so they don't appear as separate posts.
      const upload = spy.mock.calls[0]?.[1]?.body as FormData;
      expect(upload.get("published")).toBe("false");
      expect(String(spy.mock.calls[3]?.[0])).toContain("/p1/feed");
      expect(JSON.parse(String(spy.mock.calls[3]?.[1]?.body))).toMatchObject({
        message: "album",
        attached_media: [{ media_fbid: "ph1" }, { media_fbid: "ph2" }, { media_fbid: "ph3" }],
      });
    });

    it("creates no post when one of the photos fails", async () => {
      const spy = jest
        .spyOn(globalThis, "fetch")
        .mockResolvedValueOnce(ok({ id: "ph1" }))
        .mockResolvedValueOnce(ok({ error: { message: "bad image" } }, 400));
      const out = await meta.publish(ref, { text: "album", media: [img, img] });
      expect(out.status).toBe("FAILED");
      expect(out.error).toBe("Image 2: bad image");
      expect(spy.mock.calls.some(([url]) => String(url).includes("/feed"))).toBe(false);
    });
  });

  describe("LinkedIn", () => {
    const linkedin = new LinkedInAdapter();
    const ref = refOf({ accessToken: "t", memberId: "m1" });

    it("connects with a pasted token", async () => {
      jest
        .spyOn(globalThis, "fetch")
        .mockResolvedValue(ok({ sub: "m1", name: "Fulano" }));
      const res = await linkedin.connect({ handle: "Fulano", appPassword: "tok" });
      expect(res.externalId).toBe("m1");
    });

    it("publishes a text share", async () => {
      jest.spyOn(globalThis, "fetch").mockResolvedValue(ok({ id: "urn:li:share:1" }));
      const out = await linkedin.publish(ref, { text: "oi" });
      expect(out.status).toBe("PUBLISHED");
    });

    it("returns FAILED on an API error", async () => {
      jest.spyOn(globalThis, "fetch").mockResolvedValue(new Response("", { status: 500 }));
      const out = await linkedin.publish(ref, { text: "oi" });
      expect(out.status).toBe("FAILED");
    });
  });
});
