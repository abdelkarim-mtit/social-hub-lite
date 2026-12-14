import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

// Mock the API client so ClientProvider gets a deterministic client list.
vi.mock("@/lib/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api")>()),
  apiFetch: vi.fn(async (path: string) =>
    path === "/clients"
      ? [
          { id: "a", name: "Cliente A", description: null, avatarKey: null, avatarUrl: null, createdAt: "", connectionsCount: 0 },
          { id: "b", name: "Cliente B", description: null, avatarKey: null, avatarUrl: null, createdAt: "", connectionsCount: 0 },
        ]
      : [],
  ),
}));

import { ClientProvider } from "@/providers/ClientProvider";
import { ClientSelector } from "./ClientSelector";

function renderSelector() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <ClientProvider>
        <ClientSelector />
      </ClientProvider>
    </QueryClientProvider>,
  );
}

describe("ClientSelector", () => {
  beforeEach(() => localStorage.clear());

  it("auto-selects the first client and switches on selection", async () => {
    renderSelector();
    // First client becomes the selection.
    expect(await screen.findByRole("button", { name: /Cliente A/ })).toBeInTheDocument();

    // Open the dropdown and pick the second client.
    fireEvent.click(screen.getByRole("button", { name: /Cliente A/ }));
    fireEvent.click(await screen.findByRole("option", { name: /Cliente B/ }));

    await waitFor(() =>
      expect(screen.getByRole("button", { name: /Cliente B/ })).toBeInTheDocument(),
    );
  });
});
