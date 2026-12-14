import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

vi.mock("@/providers/ClientProvider", () => ({
  useClients: () => ({
    selectedClientId: "a",
    selectedClient: { id: "a", name: "Cliente A" },
  }),
}));
vi.mock("@/lib/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api")>()),
  apiFetch: vi.fn(async () => []),
}));

import { CalendarPage } from "./CalendarPage";

describe("CalendarPage", () => {
  beforeEach(() => vi.clearAllMocks());

  it("renders the calendar and navigates months", async () => {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <CalendarPage />
      </QueryClientProvider>,
    );
    expect(await screen.findByText("Calendar")).toBeInTheDocument();
    // Month navigation controls are present and clickable.
    fireEvent.click(screen.getByRole("button", { name: "Next month" }));
    fireEvent.click(screen.getByRole("button", { name: "Previous month" }));
    expect(screen.getByRole("button", { name: "Next month" })).toBeInTheDocument();
  });
});
