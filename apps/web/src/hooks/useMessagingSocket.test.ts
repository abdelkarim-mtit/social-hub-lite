import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderHook } from "@testing-library/react";

type Handler = (...args: unknown[]) => void;
const handlers: Record<string, Handler[]> = {};
const fakeSocket = {
  connected: false,
  auth: {} as Record<string, unknown>,
  connect: vi.fn(function (this: typeof fakeSocket) {
    this.connected = true;
    (handlers["connect"] ?? []).forEach((h) => h());
  }),
  on: vi.fn((ev: string, h: Handler) => {
    (handlers[ev] ??= []).push(h);
  }),
  off: vi.fn((ev: string, h: Handler) => {
    handlers[ev] = (handlers[ev] ?? []).filter((x) => x !== h);
  }),
  emit: vi.fn(),
};

vi.mock("socket.io-client", () => ({ io: () => fakeSocket }));

import { useMessagingSocket } from "./useMessagingSocket";

describe("useMessagingSocket", () => {
  beforeEach(() => {
    for (const k of Object.keys(handlers)) delete handlers[k];
    fakeSocket.connected = false;
    vi.clearAllMocks();
  });

  it("connects, subscribes to the client, and relays updates", () => {
    const onUpdate = vi.fn();
    const { unmount } = renderHook(() => useMessagingSocket("client-1", onUpdate));

    expect(fakeSocket.connect).toHaveBeenCalled();
    expect(fakeSocket.emit).toHaveBeenCalledWith("subscribe", { clientId: "client-1" });

    // Server pushes an update → callback fires.
    (handlers["updated"] ?? []).forEach((h) => h());
    expect(onUpdate).toHaveBeenCalledOnce();

    // Cleanup detaches listeners.
    unmount();
    expect(fakeSocket.off).toHaveBeenCalledWith("updated", onUpdate);
  });

  it("does nothing without a client id", () => {
    renderHook(() => useMessagingSocket(null, vi.fn()));
    expect(fakeSocket.connect).not.toHaveBeenCalled();
  });
});
