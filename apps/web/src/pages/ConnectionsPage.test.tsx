import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const blueskyPlatform = {
  id: "p-bsky",
  key: "bluesky",
  name: "Bluesky",
  isEnabled: true,
  implemented: true,
  oauth: false,
  configured: false,
};
const brokenConnection = {
  id: "conn1",
  platformKey: "bluesky",
  platformName: "Bluesky",
  externalId: "did:x",
  displayName: "Abdelkarim",
  handle: "abdelkarimmtit.bsky.social",
  avatarUrl: null,
  status: "NEEDS_REAUTH",
  maxTextLength: 300,
  createdAt: "",
};

vi.mock("@/providers/AuthProvider", () => ({ useAuth: () => ({ isAdmin: true }) }));
vi.mock("@/providers/ClientProvider", () => ({
  useClients: () => ({
    selectedClientId: "a",
    selectedClient: { id: "a", name: "Cliente A" },
  }),
}));
const metaPlatform = {
  id: "p-meta",
  key: "meta_facebook",
  name: "Facebook",
  isEnabled: false,
  implemented: true,
  oauth: true,
  configured: true,
};

vi.mock("@/lib/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api")>()),
  apiFetch: vi.fn(async (path: string) => {
    if (path === "/platforms") return [blueskyPlatform, metaPlatform];
    if (path.endsWith("/connections")) return [brokenConnection];
    if (path.includes("/oauth/")) return { url: "https://oauth.example/go" };
    return [];
  }),
}));

import { apiFetch, ApiRequestError } from "@/lib/api";
import { ConnectionsPage } from "./ConnectionsPage";

function renderPage() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <ConnectionsPage />
    </QueryClientProvider>,
  );
}

describe("ConnectionsPage", () => {
  beforeEach(() => vi.clearAllMocks());

  it("shows a Reconnect action for an unhealthy connection and opens the form prefilled", async () => {
    renderPage();

    // The broken connection surfaces its status and a prominent Reconnect button.
    expect(await screen.findByText("Reauthenticate")).toBeInTheDocument();
    fireEvent.click(await screen.findByRole("button", { name: /Reconnect/ }));

    // The form opens in reconnect mode with the handle prefilled.
    expect(await screen.findByText("Reconnect Bluesky")).toBeInTheDocument();
    expect(screen.getByLabelText("Handle")).toHaveValue("abdelkarimmtit.bsky.social");
  });

  it("verifies a single connection", async () => {
    renderPage();
    await screen.findByText("Reauthenticate");
    fireEvent.click(screen.getByRole("button", { name: "Verify connection" }));
    await waitFor(() =>
      expect(apiFetch).toHaveBeenCalledWith(
        "/clients/a/connections/conn1/verify",
        expect.objectContaining({ method: "POST" }),
      ),
    );
  });

  it("submits the connect form for a token platform", async () => {
    renderPage();
    // Open the connect form from the catalog (Bluesky "Conectar").
    fireEvent.click(await screen.findByRole("button", { name: "Connect" }));
    fireEvent.change(screen.getByLabelText("Handle"), {
      target: { value: "me.bsky.social" },
    });
    fireEvent.change(screen.getByLabelText("App password"), {
      target: { value: "xxxx-xxxx-xxxx-xxxx" },
    });
    // Two "Conectar" buttons now (catalog + form submit) — submit is the last.
    const submits = screen.getAllByRole("button", { name: "Connect" });
    fireEvent.click(submits[submits.length - 1]);

    await waitFor(() =>
      expect(apiFetch).toHaveBeenCalledWith(
        "/clients/a/connections",
        expect.objectContaining({
          method: "POST",
          body: expect.objectContaining({ handle: "me.bsky.social" }),
        }),
      ),
    );
  });

  it("asks which destination to use and sends the chosen one", async () => {
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: "Connect" }));
    fireEvent.change(screen.getByLabelText("Handle"), { target: { value: "me" } });
    fireEvent.change(screen.getByLabelText("App password"), { target: { value: "tok" } });

    vi.mocked(apiFetch).mockRejectedValueOnce(
      new ApiRequestError("DESTINATION_REQUIRED", "Choose where to publish", 409, {
        destinations: [
          { id: "p1", name: "Client A" },
          { id: "p2", name: "Client B" },
        ],
      }),
    );
    const submit = () => screen.getAllByRole("button", { name: "Connect" }).at(-1)!;
    fireEvent.click(submit());

    // Nothing is preselected: connecting stays blocked until the user chooses.
    const select = await screen.findByLabelText("Where to publish");
    expect(select).toHaveValue("");
    await waitFor(() => expect(submit()).toBeDisabled());

    fireEvent.change(select, { target: { value: "p2" } });
    fireEvent.click(submit());
    await waitFor(() =>
      expect(apiFetch).toHaveBeenCalledWith(
        "/clients/a/connections",
        expect.objectContaining({
          body: expect.objectContaining({ appPassword: "tok", destinationId: "p2" }),
        }),
      ),
    );
  });

  it("drops the offered destinations when the credential changes", async () => {
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: "Connect" }));
    fireEvent.change(screen.getByLabelText("Handle"), { target: { value: "me" } });
    fireEvent.change(screen.getByLabelText("App password"), { target: { value: "tok" } });
    vi.mocked(apiFetch).mockRejectedValueOnce(
      new ApiRequestError("DESTINATION_REQUIRED", "Choose where to publish", 409, {
        destinations: [{ id: "p1", name: "A" }, { id: "p2", name: "B" }],
      }),
    );
    fireEvent.click(screen.getAllByRole("button", { name: "Connect" }).at(-1)!);
    await screen.findByLabelText("Where to publish");

    fireEvent.change(screen.getByLabelText("App password"), { target: { value: "other" } });
    expect(screen.queryByLabelText("Where to publish")).not.toBeInTheDocument();
  });

  it("starts the OAuth flow for an OAuth platform", async () => {
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: "Connect (OAuth)" }));
    await waitFor(() =>
      expect(apiFetch).toHaveBeenCalledWith(
        "/clients/a/connections/oauth/meta_facebook/start",
      ),
    );
  });

  it("disconnects a connection after confirming", async () => {
    renderPage();
    await screen.findByText("Reauthenticate");
    fireEvent.click(screen.getByRole("button", { name: "Disconnect" }));
    // Confirm inside the dialog.
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Disconnect" }));
    await waitFor(() =>
      expect(apiFetch).toHaveBeenCalledWith(
        "/clients/a/connections/conn1",
        expect.objectContaining({ method: "DELETE" }),
      ),
    );
  });
});
