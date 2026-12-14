import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";

vi.mock("@/providers/ClientProvider", () => ({
  useClients: () => ({
    clients: [],
    selectedClient: null,
    selectedClientId: null,
    setSelectedClientId: vi.fn(),
    isLoading: false,
  }),
}));

import { Sidebar } from "./Sidebar";

describe("Sidebar", () => {
  it("renders the navigation items", () => {
    render(
      <MemoryRouter>
        <Sidebar />
      </MemoryRouter>,
    );
    for (const label of ["Overview", "Posts", "Messages", "Connections", "Team"]) {
      expect(screen.getByRole("link", { name: label })).toBeInTheDocument();
    }
  });
});
