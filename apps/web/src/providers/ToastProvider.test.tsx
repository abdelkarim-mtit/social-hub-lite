import { describe, it, expect } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { ToastProvider, useToast } from "./ToastProvider";

function Demo() {
  const toast = useToast();
  return (
    <button type="button" onClick={() => toast.success("Saved!")}>
      fire
    </button>
  );
}

describe("ToastProvider", () => {
  it("shows a toast on demand and dismisses it", async () => {
    render(
      <ToastProvider>
        <Demo />
      </ToastProvider>,
    );
    fireEvent.click(screen.getByText("fire"));
    expect(await screen.findByText("Saved!")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /dismiss/i }));
    await waitFor(() =>
      expect(screen.queryByText("Saved!")).not.toBeInTheDocument(),
    );
  });

  it("useToast is a no-op (never throws) without a provider", () => {
    function Bare() {
      const toast = useToast();
      toast.success("x");
      return <span>ok</span>;
    }
    render(<Bare />);
    expect(screen.getByText("ok")).toBeInTheDocument();
  });
});
