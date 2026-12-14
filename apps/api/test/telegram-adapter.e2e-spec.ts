import "../src/load-env";
import { TelegramAdapter } from "../src/integrations/adapters/telegram.adapter";

describe("TelegramAdapter (mocked fetch)", () => {
  const adapter = new TelegramAdapter();
  const ref = {
    externalId: "@canal",
    credentials: JSON.stringify({ token: "123:abc", chatId: "@canal" }),
  };

  afterEach(() => jest.restoreAllMocks());

  function mockFetchOnce(body: unknown, status = 200): void {
    jest
      .spyOn(globalThis, "fetch")
      .mockResolvedValue(
        new Response(JSON.stringify(body), { status }) as unknown as Response,
      );
  }

  it("connects by verifying the bot token", async () => {
    mockFetchOnce({ ok: true, result: { id: 7, username: "meu_bot" } });
    const res = await adapter.connect({ handle: "@canal", appPassword: "123:abc" });
    expect(res.externalId).toBe("@canal");
    expect(JSON.parse(res.credentials).token).toBe("123:abc");
  });

  it("publishes a text message", async () => {
    mockFetchOnce({ ok: true, result: { message_id: 555 } });
    const res = await adapter.publish(ref, { text: "olá, canal" });
    expect(res.status).toBe("PUBLISHED");
    expect(res.externalId).toBe("555");
  });

  it("returns FAILED when Telegram rejects", async () => {
    mockFetchOnce({ ok: false, description: "chat not found" }, 400);
    const res = await adapter.publish(ref, { text: "x" });
    expect(res.status).toBe("FAILED");
    expect(res.error).toContain("chat not found");
  });
});
