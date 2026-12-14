import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen } from "@testing-library/react";
import { ClientAvatar } from "./ClientAvatar";

describe("ClientAvatar", () => {
  afterEach(() => vi.restoreAllMocks());

  it("shows the initial when there is no avatar", () => {
    render(<ClientAvatar client={{ name: "Fulano", avatarUrl: null }} />);
    expect(screen.getByText("F")).toBeInTheDocument();
  });

  it("renders the image branch (not the initial) when an avatar URL is present", () => {
    // AuthImage fetches the protected URL on mount — keep it from hitting the network.
    vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("blocked"));
    render(
      <ClientAvatar client={{ name: "Fulano", avatarUrl: "/api/x/avatar/raw" }} />,
    );
    expect(screen.queryByText("F")).not.toBeInTheDocument();
  });
});
