import { describe, it, expect, vi, beforeEach } from "vitest";
import {
  render,
  screen,
  fireEvent,
  waitFor,
  within,
} from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

vi.mock("@/providers/AuthProvider", () => ({ useAuth: () => ({ isAdmin: true }) }));
vi.mock("@/providers/ClientProvider", () => ({
  useClients: () => ({
    clients: [
      {
        id: "c1",
        name: "Cliente X",
        description: null,
        avatarUrl: null,
        connectionsCount: 0,
        createdAt: "",
      },
    ],
    isLoading: false,
    isError: false,
    refetch: vi.fn(),
    setSelectedClientId: vi.fn(),
  }),
}));
vi.mock("@/lib/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api")>()),
  apiFetch: vi.fn(async () => ({ id: "c1", name: "Novo" })),
}));

import { apiFetch } from "@/lib/api";
import { ClientsPage } from "./ClientsPage";

describe("ClientsPage", () => {
  beforeEach(() => vi.clearAllMocks());

  it("creates a client through the form", async () => {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <ClientsPage />
      </QueryClientProvider>,
    );
    fireEvent.click(screen.getAllByRole("button", { name: /New client/ })[0]);
    fireEvent.change(screen.getByLabelText("Name"), {
      target: { value: "Cliente Novo" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Create" }));

    await waitFor(() =>
      expect(apiFetch).toHaveBeenCalledWith(
        "/clients",
        expect.objectContaining({
          method: "POST",
          body: expect.objectContaining({ name: "Cliente Novo" }),
        }),
      ),
    );
  });

  it("deletes a client after confirming", async () => {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <ClientsPage />
      </QueryClientProvider>,
    );
    fireEvent.click(screen.getByRole("button", { name: "Delete client" }));
    fireEvent.click(
      within(screen.getByRole("dialog")).getByRole("button", { name: "Delete" }),
    );
    await waitFor(() =>
      expect(apiFetch).toHaveBeenCalledWith(
        "/clients/c1",
        expect.objectContaining({ method: "DELETE" }),
      ),
    );
  });
});
