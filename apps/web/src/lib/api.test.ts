import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import {
  apiFetch,
  ApiRequestError,
  clearTokens,
  getAccessToken,
  setTokens,
} from "./api";

describe("api client", () => {
  beforeEach(() => {
    clearTokens();
    setTokens("access-1", "refresh-1");
  });
  afterEach(() => {
    vi.restoreAllMocks();
    clearTokens();
  });

  it("stores and reads tokens", () => {
    expect(getAccessToken()).toBe("access-1");
    clearTokens();
    expect(getAccessToken()).toBeNull();
  });

  it("parses the structured error shape into ApiRequestError", async () => {
    // New Response per call so the body isn't re-read.
    vi.spyOn(globalThis, "fetch").mockImplementation(
      async () =>
        new Response(
          JSON.stringify({ error: { code: "NOPE", message: "não deu" } }),
          { status: 400 },
        ),
    );
    let err: unknown;
    try {
      await apiFetch("/x");
    } catch (e) {
      err = e;
    }
    expect(err).toBeInstanceOf(ApiRequestError);
    expect(err).toMatchObject({ code: "NOPE", status: 400 });
  });

  it("refreshes the token once on 401 and retries", async () => {
    const fetchMock = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(new Response("", { status: 401 }))
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({ accessToken: "access-2", refreshToken: "refresh-2" }),
          { status: 200 },
        ),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ ok: true }), { status: 200 }),
      );

    const result = await apiFetch<{ ok: boolean }>("/protected");
    expect(result).toEqual({ ok: true });
    expect(getAccessToken()).toBe("access-2"); // token was rotated
    expect(fetchMock).toHaveBeenCalledTimes(3); // call, refresh, retry
  });
});
