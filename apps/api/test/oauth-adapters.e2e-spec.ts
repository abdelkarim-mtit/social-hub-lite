import "../src/load-env";
import { LinkedInAdapter } from "../src/integrations/adapters/linkedin.adapter";
import { PinterestAdapter } from "../src/integrations/adapters/pinterest.adapter";

describe("LinkedIn + Pinterest token-paste adapters", () => {
  const linkedin = new LinkedInAdapter();
  const pinterest = new PinterestAdapter();

  afterEach(() => jest.restoreAllMocks());

  describe("LinkedIn", () => {
    it("connects with a pasted token and reads the member id", async () => {
      jest
        .spyOn(globalThis, "fetch")
        .mockResolvedValue(
          new Response(JSON.stringify({ sub: "member1", name: "Fulano" }), { status: 200 }),
        );
      const res = await linkedin.connect({ handle: "Fulano", appPassword: "tok" });
      expect(res.externalId).toBe("member1");
      expect(JSON.parse(res.credentials).memberId).toBe("member1");
    });

    it("connect throws on an invalid token", async () => {
      jest
        .spyOn(globalThis, "fetch")
        .mockResolvedValue(new Response("", { status: 401 }));
      await expect(
        linkedin.connect({ handle: "x", appPassword: "bad" }),
      ).rejects.toThrow();
    });
  });

  describe("Pinterest", () => {
    it("connects with a pasted access token", async () => {
      jest
        .spyOn(globalThis, "fetch")
        .mockResolvedValue(new Response(JSON.stringify({ username: "meu_perfil" }), { status: 200 }));
      const res = await pinterest.connect({ handle: "meu_perfil", appPassword: "tok" });
      expect(res.externalId).toBe("meu_perfil");
      expect(JSON.parse(res.credentials).accessToken).toBe("tok");
    });

    it("connect throws on an invalid token", async () => {
      jest
        .spyOn(globalThis, "fetch")
        .mockResolvedValue(new Response("", { status: 401 }));
      await expect(
        pinterest.connect({ handle: "x", appPassword: "bad" }),
      ).rejects.toThrow();
    });

    const ref = { externalId: "x", credentials: JSON.stringify({ accessToken: "tok" }) };

    it("refuses to publish without an image", async () => {
      const out = await pinterest.publish(ref, { text: "só texto" });
      expect(out.status).toBe("FAILED");
      expect(out.error).toContain("imagem");
    });

    it("creates a Pin on the first board with the image as base64", async () => {
      const spy = jest
        .spyOn(globalThis, "fetch")
        .mockResolvedValueOnce(
          new Response(JSON.stringify({ items: [{ id: "board1" }] }), { status: 200 }),
        )
        .mockResolvedValueOnce(
          new Response(JSON.stringify({ id: "pin1" }), { status: 200 }),
        );
      const out = await pinterest.publish(ref, {
        text: "meu pin",
        media: [{ bytes: Buffer.from("imgbytes"), mimeType: "image/png" }],
      });
      expect(out.status).toBe("PUBLISHED");
      expect(out.externalId).toBe("pin1");
      // The Pin request carried the base64 image inline.
      const body = JSON.parse(String(spy.mock.calls[1]?.[1]?.body));
      expect(body.board_id).toBe("board1");
      expect(body.media_source.source_type).toBe("image_base64");
      expect(body.media_source.data).toBe(Buffer.from("imgbytes").toString("base64"));
    });

    it("fails clearly when the user has no board", async () => {
      jest
        .spyOn(globalThis, "fetch")
        .mockResolvedValueOnce(new Response(JSON.stringify({ items: [] }), { status: 200 }));
      const out = await pinterest.publish(ref, {
        text: "pin",
        media: [{ bytes: Buffer.from("x"), mimeType: "image/png" }],
      });
      expect(out.status).toBe("FAILED");
      expect(out.error).toContain("board");
    });
  });
});
