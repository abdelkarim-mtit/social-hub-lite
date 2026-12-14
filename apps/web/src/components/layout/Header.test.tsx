import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";

const logout = vi.fn();
vi.mock("@/providers/AuthProvider", () => ({
  useAuth: () => ({ user: { name: "Fulano" }, role: "OWNER", logout }),
}));
vi.mock("@/providers/ClientProvider", () => ({
  useClients: () => ({
    selectedClient: { id: "a", name: "Cliente A", avatarUrl: null, connectionsCount: 2 },
  }),
}));
vi.mock("@/providers/ThemeProvider", () => ({
  useTheme: () => ({ theme: "light", toggle: vi.fn() }),
}));
// Isolate Header from the notifications query.
vi.mock("./NotificationsBell", () => ({ NotificationsBell: () => <div /> }));

import { Header } from "./Header";

describe("Header", () => {
  beforeEach(() => logout.mockClear());

  it("shows the selected client and user, and logs out", () => {
    render(<Header />);
    expect(screen.getByText("Cliente A")).toBeInTheDocument();
    expect(screen.getByText("2 connected networks")).toBeInTheDocument();
    expect(screen.getByText("Fulano")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Sign out" }));
    expect(logout).toHaveBeenCalledOnce();
  });
});
