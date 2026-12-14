import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";

const toggle = vi.fn();
let theme = "light";
vi.mock("@/providers/ThemeProvider", () => ({
  useTheme: () => ({ theme, toggle }),
}));

import { ThemeToggle } from "./ThemeToggle";

describe("ThemeToggle", () => {
  beforeEach(() => {
    toggle.mockClear();
    theme = "light";
  });

  it("labels the action by the next theme and toggles on click", () => {
    render(<ThemeToggle />);
    const btn = screen.getByRole("button", { name: "Switch to dark theme" });
    fireEvent.click(btn);
    expect(toggle).toHaveBeenCalledOnce();
  });

  it("shows the opposite label in dark mode", () => {
    theme = "dark";
    render(<ThemeToggle />);
    expect(
      screen.getByRole("button", { name: "Switch to light theme" }),
    ).toBeInTheDocument();
  });
});
