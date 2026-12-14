import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

vi.mock("@/providers/AuthProvider", () => ({
  useAuth: () => ({
    user: { id: "1", name: "Fulano", email: "f@x.co" },
    role: "OWNER",
  }),
}));
vi.mock("@/providers/ThemeProvider", () => ({
  useTheme: () => ({ theme: "light", toggle: vi.fn() }),
}));
vi.mock("@/lib/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api")>()),
  apiFetch: vi.fn(async () => ({})),
}));

import { apiFetch } from "@/lib/api";
import { SettingsPage } from "./SettingsPage";

describe("SettingsPage", () => {
  beforeEach(() => vi.clearAllMocks());

  it("submits a password change", async () => {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <SettingsPage />
      </QueryClientProvider>,
    );
    fireEvent.change(screen.getByLabelText("Current password"), {
      target: { value: "atual123" },
    });
    fireEvent.change(screen.getByLabelText("New password"), {
      target: { value: "novasenha123" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save new password" }));

    await waitFor(() =>
      expect(apiFetch).toHaveBeenCalledWith(
        "/auth/change-password",
        expect.objectContaining({
          method: "POST",
          body: expect.objectContaining({ newPassword: "novasenha123" }),
        }),
      ),
    );
  });
});
