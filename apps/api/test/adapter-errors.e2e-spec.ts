import "../src/load-env";
import { MastodonAdapter } from "../src/integrations/adapters/mastodon.adapter";
import { TelegramAdapter } from "../src/integrations/adapters/telegram.adapter";
import { MetaAdapter } from "../src/integrations/adapters/meta.adapter";

const refOf = (creds: object) => ({ externalId: "x", credentials: JSON.stringify(creds) });
const ok = (body: object, status = 200) => new Response(JSON.stringify(body), { status });
const bad = (status = 422) => new Response(JSON.stringify({ error: "nope" }), { status });

describe("Adapter error paths", () => {
  afterEach(() => jest.restoreAllMocks());

  describe("Mastodon", () => {
    const mastodon = new MastodonAdapter();

    it("connect throws on an invalid token", async () => {
      jest.spyOn(globalThis, "fetch").mockResolvedValue(new Response("", { status: 401 }));
      await expect(
        mastodon.connect({ handle: "mastodon.social", appPassword: "bad" }),
      ).rejects.toThrow();
    });

    it("publish returns FAILED when the API errors", async () => {
      jest.spyOn(globalThis, "fetch").mockResolvedValue(bad());
      const out = await mastodon.publish(
        refOf({ instanceUrl: "https://mastodon.social", accessToken: "t" }),
        { text: "x" },
      );
      expect(out.status).toBe("FAILED");
    });
  });

  describe("Telegram", () => {
    const telegram = new TelegramAdapter();

    it("connect throws when the bot token is invalid", async () => {
      jest.spyOn(globalThis, "fetch").mockResolvedValue(ok({ ok: false }));
      await expect(
        telegram.connect({ handle: "@canal", appPassword: "bad" }),
      ).rejects.toThrow();
    });

    it("publish returns FAILED when Telegram rejects", async () => {
      jest.spyOn(globalThis, "fetch").mockResolvedValue(ok({ ok: false }, 400));
      const out = await telegram.publish(refOf({ token: "t", chatId: "@c" }), {
        text: "x",
      });
      expect(out.status).toBe("FAILED");
    });
  });

  describe("Meta", () => {
    const meta = new MetaAdapter();

    it("publish fails when there is no Page", async () => {
      const out = await meta.publish(refOf({ userToken: "t", pages: [] }), { text: "x" });
      expect(out.status).toBe("FAILED");
      expect(out.error).toContain("Page");
    });

    it("publish returns FAILED when the Graph API errors", async () => {
      jest
        .spyOn(globalThis, "fetch")
        .mockResolvedValue(ok({ error: { message: "deu ruim" } }, 400));
      const out = await meta.publish(
        refOf({ userToken: "t", pages: [{ id: "p1", name: "P", token: "pt" }] }),
        { text: "x" },
      );
      expect(out.status).toBe("FAILED");
      expect(out.error).toContain("deu ruim");
    });
  });
});
