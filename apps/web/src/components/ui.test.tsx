import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { Button, StatusPill, EmptyState } from "./ui";

describe("StatusPill", () => {
  it("maps known statuses to labels", () => {
    render(<StatusPill status="PUBLISHED" />);
    expect(screen.getByText("Published")).toBeInTheDocument();
  });
  it("shows failures", () => {
    render(<StatusPill status="FAILED" />);
    expect(screen.getByText("Failed")).toBeInTheDocument();
  });
  it("falls back to the raw status when unknown", () => {
    render(<StatusPill status="WEIRD" />);
    expect(screen.getByText("WEIRD")).toBeInTheDocument();
  });
});

describe("Button", () => {
  it("is disabled while loading", () => {
    render(<Button loading>Enviar</Button>);
    expect(screen.getByRole("button")).toBeDisabled();
  });
  it("calls onClick when enabled", () => {
    const onClick = vi.fn();
    render(<Button onClick={onClick}>Ok</Button>);
    fireEvent.click(screen.getByRole("button"));
    expect(onClick).toHaveBeenCalledOnce();
  });
});

describe("EmptyState", () => {
  it("renders the title and description", () => {
    render(<EmptyState title="Nada aqui" description="Sem itens" />);
    expect(screen.getByText("Nada aqui")).toBeInTheDocument();
    expect(screen.getByText("Sem itens")).toBeInTheDocument();
  });
});
