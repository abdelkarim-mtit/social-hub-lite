import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

vi.mock("@/lib/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api")>()),
  uploadFile: vi.fn(async () => ({ id: "a" })),
}));

import { uploadFile } from "@/lib/api";
import { ClientAvatarUpload } from "./ClientAvatarUpload";

describe("ClientAvatarUpload", () => {
  beforeEach(() => vi.clearAllMocks());

  it("uploads the chosen file to the client avatar endpoint", async () => {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const { container } = render(
      <QueryClientProvider client={qc}>
        <ClientAvatarUpload clientId="c1" />
      </QueryClientProvider>,
    );
    // The trigger button is accessible.
    expect(screen.getByRole("button", { name: "Trocar logo" })).toBeInTheDocument();

    const input = container.querySelector('input[type="file"]') as HTMLInputElement;
    const file = new File(["x"], "logo.png", { type: "image/png" });
    await userEvent.upload(input, file);

    expect(uploadFile).toHaveBeenCalledWith("/clients/c1/avatar", file);
  });
});
