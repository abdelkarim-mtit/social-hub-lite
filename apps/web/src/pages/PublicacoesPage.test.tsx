import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const client = {
  id: "a",
  name: "Cliente A",
  description: null,
  avatarKey: null,
  avatarUrl: null,
  createdAt: "",
  connectionsCount: 1,
};
const connection = {
  id: "conn1",
  platformKey: "bluesky",
  platformName: "Bluesky",
  externalId: "did:x",
  displayName: "Me",
  handle: "me.bsky.social",
  avatarUrl: null,
  status: "CONNECTED",
  maxTextLength: 500,
  maxImages: 1,
  createdAt: "",
};
const draftPost = {
  id: "post-draft",
  text: "rascunho antigo",
  status: "DRAFT",
  scheduledAt: null,
  createdAt: "2026-01-01T00:00:00Z",
  media: [],
  targets: [
    {
      id: "t1",
      status: "DRAFT",
      connectionId: "conn1",
      platformKey: "bluesky",
      platformName: "Bluesky",
      handle: "me.bsky.social",
      externalId: null,
      caption: null,
      error: null,
    },
  ],
};

const library = ["one", "two"].map((id) => ({
  id,
  type: "IMAGE",
  url: `/api/${id}`,
  fileName: `${id}.png`,
}));

vi.mock("@/components/AuthImage", () => ({
  AuthImage: ({ alt }: { alt: string }) => <span>{alt}</span>,
}));
vi.mock("@/lib/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api")>()),
  apiFetch: vi.fn(
    async (path: string, opts?: { method?: string; body?: { text?: string } }) => {
      if (path === "/clients") return [client];
      if (path.endsWith("/connections")) return [connection];
      if (path.endsWith("/media")) return library;
      if (path.includes("/posts")) {
        if (opts?.method === "POST") {
          return {
            id: "post1",
            text: opts.body?.text ?? "",
            status: "QUEUED",
            scheduledAt: null,
            createdAt: "",
            media: [],
            targets: [],
          };
        }
        if (opts?.method === "PATCH") {
          return { ...draftPost, text: opts.body?.text ?? "" };
        }
        return [draftPost];
      }
      return [];
    },
  ),
}));

import { apiFetch } from "@/lib/api";
import { ClientProvider } from "@/providers/ClientProvider";
import { PublicacoesPage } from "./PublicacoesPage";

function renderComposer() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <ClientProvider>
        <PublicacoesPage />
      </ClientProvider>
    </QueryClientProvider>,
  );
}

describe("PublicacoesPage composer", () => {
  beforeEach(() => {
    localStorage.clear();
    vi.clearAllMocks();
  });

  it("publishes the typed text to the connected network", async () => {
    renderComposer();
    const textarea = await screen.findByPlaceholderText("What do you want to publish?");
    // Counter reflects the selected network's own limit (500), not the 300 default.
    expect(await screen.findByText("0/500")).toBeInTheDocument();
    fireEvent.change(textarea, { target: { value: "olá, Bluesky" } });

    fireEvent.click(screen.getByRole("button", { name: "Publish" }));

    await waitFor(() =>
      expect(apiFetch).toHaveBeenCalledWith(
        "/clients/a/posts",
        expect.objectContaining({
          method: "POST",
          body: expect.objectContaining({
            text: "olá, Bluesky",
            connectionIds: ["conn1"],
          }),
        }),
      ),
    );
  });

  it("sends per-network captions when personalization is on", async () => {
    renderComposer();
    await screen.findByPlaceholderText("What do you want to publish?");

    fireEvent.click(screen.getByLabelText("Customize text per network"));
    const perNetwork = await screen.findByPlaceholderText("Text for this network…");
    fireEvent.change(perNetwork, { target: { value: "só no Bluesky" } });

    fireEvent.click(screen.getByRole("button", { name: "Publish" }));

    await waitFor(() =>
      expect(apiFetch).toHaveBeenCalledWith(
        "/clients/a/posts",
        expect.objectContaining({
          body: expect.objectContaining({
            captions: [{ connectionId: "conn1", text: "só no Bluesky" }],
          }),
        }),
      ),
    );
  });

  it("blocks publishing, but not drafts, when a network would drop images", async () => {
    renderComposer();
    const textarea = await screen.findByPlaceholderText("What do you want to publish?");
    fireEvent.change(textarea, { target: { value: "album" } });
    fireEvent.click(screen.getByRole("button", { name: "Attach image" }));

    fireEvent.click(await screen.findByRole("button", { name: "one.png" }));
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Publish" })).toBeEnabled();

    fireEvent.click(screen.getByRole("button", { name: "two.png" }));
    expect(screen.getByRole("alert")).toHaveTextContent("Bluesky: maximum images per post: 1.");
    expect(screen.getByRole("button", { name: "Publish" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Save draft" })).toBeEnabled();
  });

  it("saves a draft", async () => {
    renderComposer();
    const textarea = await screen.findByPlaceholderText("What do you want to publish?");
    fireEvent.change(textarea, { target: { value: "rascunho" } });
    fireEvent.click(screen.getByRole("button", { name: "Save draft" }));
    await waitFor(() =>
      expect(apiFetch).toHaveBeenCalledWith(
        "/clients/a/posts",
        expect.objectContaining({ body: expect.objectContaining({ draft: true }) }),
      ),
    );
  });

  it("schedules a post when a date is set", async () => {
    const { container } = renderComposer();
    const textarea = await screen.findByPlaceholderText("What do you want to publish?");
    fireEvent.change(textarea, { target: { value: "agendado" } });
    const dt = container.querySelector('input[type="datetime-local"]') as HTMLInputElement;
    fireEvent.change(dt, { target: { value: "2099-01-01T10:00" } });
    fireEvent.click(screen.getByRole("button", { name: "Schedule" }));
    await waitFor(() =>
      expect(apiFetch).toHaveBeenCalledWith(
        "/clients/a/posts",
        expect.objectContaining({
          body: expect.objectContaining({ scheduledAt: expect.any(String) }),
        }),
      ),
    );
  });

  it("publishes a draft now and cancels another from the history", async () => {
    renderComposer();
    fireEvent.click(await screen.findByRole("button", { name: "Publish now" }));
    await waitFor(() =>
      expect(apiFetch).toHaveBeenCalledWith(
        "/clients/a/posts/post-draft/publish",
        expect.objectContaining({ method: "POST" }),
      ),
    );
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    await waitFor(() =>
      expect(apiFetch).toHaveBeenCalledWith(
        "/clients/a/posts/post-draft/cancel",
        expect.objectContaining({ method: "POST" }),
      ),
    );
  });

  it("loads a draft into the composer and saves the edit via PATCH", async () => {
    renderComposer();
    // Draft card offers an Edit action.
    fireEvent.click(await screen.findByRole("button", { name: "Edit" }));

    const textarea = await screen.findByPlaceholderText("What do you want to publish?");
    expect(textarea).toHaveValue("rascunho antigo");
    fireEvent.change(textarea, { target: { value: "rascunho editado" } });

    fireEvent.click(screen.getByRole("button", { name: "Save changes" }));

    await waitFor(() =>
      expect(apiFetch).toHaveBeenCalledWith(
        "/clients/a/posts/post-draft",
        expect.objectContaining({
          method: "PATCH",
          body: expect.objectContaining({ text: "rascunho editado" }),
        }),
      ),
    );
  });
});
