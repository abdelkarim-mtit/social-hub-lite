import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { PlaceholderPage } from "./PlaceholderPage";

describe("PlaceholderPage", () => {
  it("renders the title and phase, honestly labeled", () => {
    render(<PlaceholderPage title="Relatórios" phase="Fase 7" />);
    expect(screen.getByRole("heading", { name: "Relatórios" })).toBeInTheDocument();
    expect(screen.getByText("Under construction")).toBeInTheDocument();
    expect(screen.getByText(/Fase 7/)).toBeInTheDocument();
  });
});
