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
const devConnection = {
  id: "dev1",
  platformKey: "dev_to",
  platformName: "DEV (dev.to)",
  externalId: "42",
  displayName: "Me",
  handle: "mydev",
  avatarUrl: null,
  status: "CONNECTED",
  maxTextLength: 0,
  createdAt: "",
};

vi.mock("@/lib/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api")>()),
  apiFetch: vi.fn(
    async (path: string, opts?: { method?: string; body?: Record<string, unknown> }) => {
      if (path === "/clients") return [client];
      if (path.endsWith("/connections")) return [devConnection];
      if (path.endsWith("/media")) return [];
      if (path.includes("/articles")) {
        if (opts?.method === "POST") {
          return {
            id: "art1",
            title: String(opts.body?.title ?? ""),
            bodyMarkdown: String(opts.body?.bodyMarkdown ?? ""),
            tags: [],
            canonicalUrl: null,
            status: "QUEUED",
            scheduledAt: null,
            createdAt: "",
            cover: null,
            targets: [],
          };
        }
        return [];
      }
      return [];
    },
  ),
}));

import { apiFetch } from "@/lib/api";
import { ClientProvider } from "@/providers/ClientProvider";
import { ArtigosPage } from "./ArtigosPage";

function renderPage() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <ClientProvider>
        <ArtigosPage />
      </ClientProvider>
    </QueryClientProvider>,
  );
}

describe("ArtigosPage", () => {
  beforeEach(() => vi.clearAllMocks());

  it("creates an article through the composer", async () => {
    renderPage();
    // Select the dev.to connection.
    fireEvent.click(await screen.findByRole("button", { name: /DEV \(dev\.to\)/ }));
    fireEvent.change(screen.getByPlaceholderText("Article title"), {
      target: { value: "My first article" },
    });
    fireEvent.change(screen.getByPlaceholderText("Write your article in Markdown…"), {
      target: { value: "# Hello world" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Publish" }));

    await waitFor(() =>
      expect(apiFetch).toHaveBeenCalledWith(
        "/clients/a/articles",
        expect.objectContaining({
          method: "POST",
          body: expect.objectContaining({
            title: "My first article",
            bodyMarkdown: "# Hello world",
          }),
        }),
      ),
    );
  });

  it("toggles the Markdown preview", async () => {
    renderPage();
    fireEvent.change(await screen.findByPlaceholderText("Write your article in Markdown…"), {
      target: { value: "# Heading" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Preview" }));
    // The rendered preview shows the heading text (no editor textarea now).
    expect(await screen.findByText("Heading")).toBeInTheDocument();
    expect(
      screen.queryByPlaceholderText("Write your article in Markdown…"),
    ).not.toBeInTheDocument();
  });
});
