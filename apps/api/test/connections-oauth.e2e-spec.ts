import "../src/load-env";
import type { INestApplication } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import { prisma } from "@shl/database";
import { AppModule } from "../src/app.module";
import { MetaAdapter } from "../src/integrations/adapters/meta.adapter";
import { ConnectionsService } from "../src/connections/connections.service";
import { OAuthStateService } from "../src/connections/oauth-state.service";

// Fake OAuth adapter standing in for Meta — exercises the full OAuth flow
// (start → provider → callback → stored connection) without a real provider.
const fakeMeta = {
  key: "meta_facebook",
  oauth: {
    isConfigured: () => true,
    getAuthorizationUrl: ({ state }: { state: string }) =>
      `https://auth.example/dialog?state=${state}`,
    exchangeCode: async () => ({
      externalId: "fb-page-1",
      displayName: "Minha Página",
      handle: "minha_pagina",
      credentials: JSON.stringify({ userToken: "t", pages: [] }),
    }),
  },
  async connect() {
    throw new Error("OAuth");
  },
  async verify() {
    return true;
  },
  async publish() {
    return { status: "PUBLISHED" as const, externalId: "x" };
  },
};

describe("Connections OAuth (e2e, fake adapter)", () => {
  let app: INestApplication;
  let connections: ConnectionsService;
  let oauthState: OAuthStateService;
  const stamp = Date.now();
  let workspaceId = "";
  let clientId = "";
  const ctx = () => ({
    userId: "00000000-0000-0000-0000-000000000000",
    email: `o_${stamp}@teste.dev`,
    workspaceId,
    role: "OWNER" as const,
    clientAccountIds: [],
    isAdmin: true,
  });

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(MetaAdapter)
      .useValue(fakeMeta)
      .compile();
    app = moduleRef.createNestApplication();
    await app.init();
    connections = app.get(ConnectionsService);
    oauthState = app.get(OAuthStateService);

    const ws = await prisma.workspace.create({
      data: { slug: `wso_${stamp}`, name: "WS OAuth" },
    });
    workspaceId = ws.id;
    const client = await prisma.clientAccount.create({
      data: { workspaceId, name: "OAuth Client" },
    });
    clientId = client.id;
  });

  afterAll(async () => {
    await prisma.socialConnection.deleteMany({ where: { workspaceId } });
    await prisma.clientAccount.deleteMany({ where: { id: clientId } });
    await prisma.workspace.deleteMany({ where: { id: workspaceId } });
    await app.close();
    await prisma.$disconnect();
  });

  it("builds the authorization URL with a signed state", async () => {
    const { url } = await connections.oauthStart(ctx(), clientId, "meta_facebook");
    expect(url).toContain("auth.example");
    expect(url).toContain("state=");
  });

  it("exchanges the callback and stores the connection", async () => {
    const state = await oauthState.sign({
      userId: ctx().userId,
      workspaceId,
      clientId,
      platformKey: "meta_facebook",
    });
    const returnedClient = await connections.oauthCallback("the-code", state);
    expect(returnedClient).toBe(clientId);

    const list = await connections.listForClient(ctx(), clientId);
    expect(list.some((c: { platformKey: string }) => c.platformKey === "meta_facebook")).toBe(
      true,
    );
  });

  it("rejects a tampered/invalid state", async () => {
    await expect(connections.oauthCallback("code", "not-a-real-state")).rejects.toThrow();
  });
});
