import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { ConfirmDialog } from "./ConfirmDialog";

describe("ConfirmDialog", () => {
  const base = {
    title: "Excluir cliente",
    message: 'Excluir "Demo"?',
    onConfirm: vi.fn(),
    onCancel: vi.fn(),
  };

  it("renders nothing when closed", () => {
    render(<ConfirmDialog open={false} {...base} />);
    expect(screen.queryByText("Excluir cliente")).not.toBeInTheDocument();
  });

  it("shows title/message and wires the buttons", () => {
    const onConfirm = vi.fn();
    const onCancel = vi.fn();
    render(
      <ConfirmDialog open title="Excluir" message="Tem certeza?" onConfirm={onConfirm} onCancel={onCancel} />,
    );
    expect(screen.getByText("Tem certeza?")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Delete" }));
    expect(onConfirm).toHaveBeenCalledOnce();
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(onCancel).toHaveBeenCalledOnce();
  });
});
