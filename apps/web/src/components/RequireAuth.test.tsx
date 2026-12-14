import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { MemoryRouter, Routes, Route } from "react-router-dom";

let authState: { user: unknown; loading: boolean } = { user: null, loading: false };
vi.mock("@/providers/AuthProvider", () => ({ useAuth: () => authState }));

import { RequireAuth } from "./RequireAuth";

function renderAt(initial = "/app") {
  return render(
    <MemoryRouter initialEntries={[initial]}>
      <Routes>
        <Route element={<RequireAuth />}>
          <Route path="/app" element={<div>Área protegida</div>} />
        </Route>
        <Route path="/login" element={<div>Tela de login</div>} />
      </Routes>
    </MemoryRouter>,
  );
}

describe("RequireAuth", () => {
  it("renders the outlet when authenticated", () => {
    authState = { user: { id: "1" }, loading: false };
    renderAt();
    expect(screen.getByText("Área protegida")).toBeInTheDocument();
  });

  it("redirects to /login when not authenticated", () => {
    authState = { user: null, loading: false };
    renderAt();
    expect(screen.getByText("Tela de login")).toBeInTheDocument();
  });

  it("shows a spinner while loading", () => {
    authState = { user: null, loading: true };
    const { container } = renderAt();
    expect(container.querySelector("svg")).toBeInTheDocument();
    expect(screen.queryByText("Tela de login")).not.toBeInTheDocument();
  });
});
