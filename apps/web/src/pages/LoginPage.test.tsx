import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";

vi.mock("@/lib/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api")>()),
  apiFetch: vi.fn(async (path: string) =>
    path === "/auth/login"
      ? { user: { id: "1", email: "a@b.co", name: "A" }, accessToken: "x", refreshToken: "y" }
      : { user: { id: "1", email: "a@b.co", name: "A" }, memberships: [], clientAccountIds: [] },
  ),
  getAccessToken: () => null,
  getRefreshToken: () => null,
  setTokens: vi.fn(),
  clearTokens: vi.fn(),
}));

import { apiFetch } from "@/lib/api";
import { AuthProvider } from "@/providers/AuthProvider";
import { LoginPage } from "./LoginPage";

function renderLogin() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <AuthProvider>
        <MemoryRouter>
          <LoginPage />
        </MemoryRouter>
      </AuthProvider>
    </QueryClientProvider>,
  );
}

describe("LoginPage", () => {
  beforeEach(() => vi.clearAllMocks());

  it("does not submit when fields are empty (validation blocks it)", async () => {
    renderLogin();
    fireEvent.click(await screen.findByRole("button", { name: "Sign in" }));
    // Give the async (zod) validation time to run.
    await new Promise((r) => setTimeout(r, 50));
    expect(apiFetch).not.toHaveBeenCalledWith("/auth/login", expect.anything());
  });

  it("submits valid credentials to /auth/login", async () => {
    renderLogin();
    fireEvent.change(screen.getByLabelText("E-mail"), {
      target: { value: "admin@teste.dev" },
    });
    fireEvent.change(screen.getByLabelText("Password"), {
      target: { value: "senha12345" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Sign in" }));
    await waitFor(() =>
      expect(apiFetch).toHaveBeenCalledWith(
        "/auth/login",
        expect.objectContaining({ method: "POST" }),
      ),
    );
  });
});
