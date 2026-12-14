import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";

vi.mock("@/providers/ClientProvider", () => ({
  useClients: () => ({ selectedClientId: "a", selectedClient: { id: "a", name: "A" } }),
}));
vi.mock("@/lib/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api")>()),
  apiFetch: vi.fn(async () => ({
    clients: 3,
    connections: 2,
    scheduledPosts: 1,
    failedPosts: 0,
    pendingMessages: 5,
  })),
}));

import { DashboardPage } from "./DashboardPage";

describe("DashboardPage", () => {
  beforeEach(() => vi.clearAllMocks());

  it("renders the summary stats", async () => {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <MemoryRouter>
          <DashboardPage />
        </MemoryRouter>
      </QueryClientProvider>,
    );
    expect(await screen.findByText("Clients")).toBeInTheDocument();
    expect(await screen.findByText("3")).toBeInTheDocument(); // clients count
    expect(screen.getByText("5")).toBeInTheDocument(); // pending messages
  });
});
