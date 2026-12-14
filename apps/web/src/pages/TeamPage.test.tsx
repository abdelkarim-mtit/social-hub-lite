import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

vi.mock("@/providers/AuthProvider", () => ({ useAuth: () => ({ isAdmin: true }) }));
vi.mock("@/lib/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api")>()),
  apiFetch: vi.fn(async (path: string) =>
    path.includes("/workspace/members")
      ? [
          {
            userId: "u1",
            email: "ana@x.co",
            name: "Ana",
            role: "OWNER",
            isActive: true,
          },
        ]
      : [],
  ),
}));

import { TeamPage } from "./TeamPage";

describe("TeamPage", () => {
  beforeEach(() => vi.clearAllMocks());

  it("lists workspace members", async () => {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <TeamPage />
      </QueryClientProvider>,
    );
    expect(await screen.findByText("Ana")).toBeInTheDocument();
    expect(screen.getByText("ana@x.co")).toBeInTheDocument();
  });
});
