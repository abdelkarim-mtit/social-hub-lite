import { describe, it, expect } from "vitest";
import { render } from "@testing-library/react";
import { StatusPill, Badge } from "./ui";

// Snapshot tests: freeze the rendered markup so accidental structural changes are
// caught. Update intentionally with `vitest -u`.
describe("UI snapshots", () => {
  it("StatusPill (PUBLISHED) markup is stable", () => {
    const { container } = render(<StatusPill status="PUBLISHED" />);
    expect(container.firstChild).toMatchSnapshot();
  });

  it("Badge markup is stable", () => {
    const { container } = render(<Badge>novo</Badge>);
    expect(container.firstChild).toMatchSnapshot();
  });
});
