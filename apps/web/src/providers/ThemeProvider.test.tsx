import { describe, it, expect } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { ThemeProvider, useTheme } from "./ThemeProvider";

function Probe() {
  const { theme, toggle } = useTheme();
  return (
    <button onClick={toggle} data-current={theme}>
      alternar
    </button>
  );
}

describe("ThemeProvider", () => {
  it("toggles the theme and reflects it on <html data-theme>", () => {
    render(
      <ThemeProvider>
        <Probe />
      </ThemeProvider>,
    );
    const before = document.documentElement.getAttribute("data-theme");
    fireEvent.click(screen.getByRole("button"));
    const after = document.documentElement.getAttribute("data-theme");
    expect(after).not.toBe(before);
    expect(["light", "dark"]).toContain(after);
  });
});
