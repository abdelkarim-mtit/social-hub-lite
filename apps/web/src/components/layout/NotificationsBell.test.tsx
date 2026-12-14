import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";

vi.mock("@/lib/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api")>()),
  apiFetch: vi.fn(async (path: string) =>
    path === "/notifications"
      ? {
          unread: 1,
          items: [
            {
              id: "n1",
              type: "post.failed",
              payload: { platform: "Bluesky" },
              read: false,
              createdAt: "",
            },
          ],
        }
      : {},
  ),
}));

import { apiFetch } from "@/lib/api";
import { NotificationsBell } from "./NotificationsBell";

function renderBell() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter>
        <NotificationsBell />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe("NotificationsBell", () => {
  beforeEach(() => vi.clearAllMocks());

  it("opens the panel and marks all as read", async () => {
    renderBell();
    // Open the dropdown.
    fireEvent.click(screen.getByRole("button", { name: /notifica/i }));
    expect(await screen.findByText(/Failed to publish on Bluesky/)).toBeInTheDocument();

    fireEvent.click(screen.getByText(/mark all read/i));
    await waitFor(() =>
      expect(apiFetch).toHaveBeenCalledWith(
        "/notifications/read-all",
        expect.objectContaining({ method: "POST" }),
      ),
    );
  });
});
