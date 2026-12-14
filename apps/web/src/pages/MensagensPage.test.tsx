import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const client = {
  id: "a",
  name: "Cliente A",
  description: null,
  avatarKey: null,
  avatarUrl: null,
  createdAt: "",
  connectionsCount: 1,
};
const conversation = {
  id: "conv1",
  externalId: "c",
  contactName: "Fulano",
  contactHandle: "fulano",
  contactAvatarUrl: null,
  status: "OPEN",
  unreadCount: 1,
  lastMessageAt: null,
  platformKey: "bluesky",
  platformName: "Bluesky",
};

// Socket is real-time glue — stub it out in tests.
vi.mock("@/hooks/useMessagingSocket", () => ({ useMessagingSocket: () => {} }));

vi.mock("@/lib/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api")>()),
  apiFetch: vi.fn(
    async (path: string, opts?: { method?: string; body?: { text?: string } }) => {
      if (path === "/clients") return [client];
      if (path.endsWith("/quick-replies")) {
        return [{ id: "qr1", title: "Saudação", body: "Olá! Como ajudo?" }];
      }
      if (path.endsWith("/sync")) return { success: true, conversations: 1, errors: [] };
      if (path.includes("/conversations/") && path.endsWith("/messages")) {
        if (opts?.method === "POST") {
          return { id: "m2", direction: "OUTBOUND", body: opts.body?.text, sentAt: "", status: "SENT" };
        }
        return [{ id: "m1", direction: "INBOUND", body: "oi, tudo bem?", sentAt: "", status: "RECEIVED" }];
      }
      if (path.includes("/conversations")) return [conversation];
      return [];
    },
  ),
}));

import { apiFetch } from "@/lib/api";
import { ClientProvider } from "@/providers/ClientProvider";
import { MensagensPage } from "./MensagensPage";

function renderInbox() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <ClientProvider>
        <MensagensPage />
      </ClientProvider>
    </QueryClientProvider>,
  );
}

describe("MensagensPage inbox", () => {
  beforeEach(() => {
    localStorage.clear();
    vi.clearAllMocks();
  });

  it("opens a conversation and sends a reply", async () => {
    renderInbox();
    // Conversation appears in the list.
    fireEvent.click(await screen.findByText("Fulano"));
    // Thread loads the inbound message.
    expect(await screen.findByText("oi, tudo bem?")).toBeInTheDocument();

    const input = screen.getByPlaceholderText("Write a reply…");
    fireEvent.change(input, { target: { value: "claro!" } });
    fireEvent.submit(input.closest("form")!);

    await waitFor(() =>
      expect(apiFetch).toHaveBeenCalledWith(
        "/clients/a/conversations/conv1/messages",
        expect.objectContaining({
          method: "POST",
          body: expect.objectContaining({ text: "claro!" }),
        }),
      ),
    );
  });

  it("triggers a sync", async () => {
    renderInbox();
    fireEvent.click(await screen.findByRole("button", { name: /Sync/ }));
    await waitFor(() =>
      expect(apiFetch).toHaveBeenCalledWith(
        "/clients/a/conversations/sync",
        expect.objectContaining({ method: "POST" }),
      ),
    );
  });

  it("resolves an open conversation", async () => {
    renderInbox();
    fireEvent.click(await screen.findByText("Fulano"));
    fireEvent.click(await screen.findByRole("button", { name: "Resolve" }));
    await waitFor(() =>
      expect(apiFetch).toHaveBeenCalledWith(
        "/clients/a/conversations/conv1/status",
        expect.objectContaining({ body: expect.objectContaining({ status: "RESOLVED" }) }),
      ),
    );
  });

  it("saves the current reply as a quick reply", async () => {
    renderInbox();
    fireEvent.click(await screen.findByText("Fulano"));
    const input = await screen.findByPlaceholderText("Write a reply…");
    fireEvent.change(input, { target: { value: "resposta padrão" } });
    fireEvent.click(screen.getByRole("button", { name: "Quick replies" }));
    fireEvent.click(await screen.findByRole("button", { name: /Save current/ }));
    await waitFor(() =>
      expect(apiFetch).toHaveBeenCalledWith(
        "/clients/a/quick-replies",
        expect.objectContaining({
          method: "POST",
          body: expect.objectContaining({ body: "resposta padrão" }),
        }),
      ),
    );
  });

  it("deletes a quick reply from the inbox", async () => {
    renderInbox();
    fireEvent.click(await screen.findByText("Fulano"));
    await screen.findByText("oi, tudo bem?");

    fireEvent.click(screen.getByRole("button", { name: "Quick replies" }));
    fireEvent.click(await screen.findByRole("button", { name: "Remove Saudação" }));

    await waitFor(() =>
      expect(apiFetch).toHaveBeenCalledWith(
        "/clients/a/quick-replies/qr1",
        expect.objectContaining({ method: "DELETE" }),
      ),
    );
  });
});
