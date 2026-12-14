import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

vi.mock("@/providers/AuthProvider", () => ({
  useAuth: () => ({ isAdmin: true, role: "OWNER" }),
}));
vi.mock("@/providers/ClientProvider", () => ({
  useClients: () => ({
    selectedClientId: "a",
    selectedClient: { id: "a", name: "Cliente A" },
  }),
}));
vi.mock("@/lib/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api")>()),
  apiFetch: vi.fn(async () => [
    { id: "m1", type: "IMAGE", url: "/api/x/raw", fileName: "foto.png", createdAt: "" },
  ]),
  uploadFile: vi.fn(async () => ({ id: "m2" })),
}));

import { apiFetch, uploadFile } from "@/lib/api";
import { MediaPage } from "./MediaPage";

function renderMedia() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <MediaPage />
    </QueryClientProvider>,
  );
}

describe("MediaPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    // AuthImage fetches the raw URL — keep it off the network.
    vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("blocked"));
  });

  it("lists library items", async () => {
    renderMedia();
    expect(await screen.findByText("foto.png")).toBeInTheDocument();
  });

  it("uploads a chosen file", async () => {
    const { container } = renderMedia();
    const input = container.querySelector('input[type="file"]') as HTMLInputElement;
    const file = new File(["x"], "nova.png", { type: "image/png" });
    await userEvent.upload(input, file);
    expect(uploadFile).toHaveBeenCalledWith("/clients/a/media", file);
  });

  it("deletes a media item", async () => {
    renderMedia();
    await screen.findByText("foto.png");
    fireEvent.click(screen.getByRole("button", { name: "Delete media" }));
    await waitFor(() =>
      expect(apiFetch).toHaveBeenCalledWith(
        "/clients/a/media/m1",
        expect.objectContaining({ method: "DELETE" }),
      ),
    );
  });
});
