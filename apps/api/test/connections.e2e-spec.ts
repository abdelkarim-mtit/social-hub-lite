import "../src/load-env";
import type { INestApplication } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import { prisma, ConnectionStatus } from "@shl/database";
import { AppModule } from "../src/app.module";
import { BlueskyAdapter } from "../src/integrations/adapters/bluesky.adapter";
import {
  DestinationRequiredError,
  type ConnectInput,
} from "../src/integrations/platform-adapter";
import { CryptoService } from "../src/integrations/crypto.service";
import { ConnectionsService } from "../src/connections/connections.service";
import { ConnectionHealthService } from "../src/connections/connection-health.service";

// Fake adapter whose verify() depends on the (decrypted) credentials.
const fakeBluesky = {
  key: "bluesky",
  async connect(input: ConnectInput) {
    if (input.handle === "many" && !input.destinationId) {
      throw new DestinationRequiredError([
        { id: "d1", name: "One" },
        { id: "d2", name: "Two" },
      ]);
    }
    if (input.destinationId) {
      return { externalId: input.destinationId, credentials: JSON.stringify({ good: true }) };
    }
    return { externalId: "did:fake", credentials: JSON.stringify({ good: true }) };
  },
  async verify(ref: { credentials: string }) {
    return ref.credentials.includes("good");
  },
  async reverify(ref: { credentials: string }) {
    const ok = ref.credentials.includes("good");
    // Simulate a session rotation when the stored creds carry a "rotate" marker.
    const credentials =
      ok && ref.credentials.includes("rotate")
        ? JSON.stringify({ good: true, rotatedAt: 123 })
        : null;
    return { ok, credentials };
  },
  async publish() {
    return { status: "PUBLISHED" as const, externalId: "at://x" };
  },
};

describe("Connections verify (e2e, fake adapter)", () => {
  let app: INestApplication;
  let connections: ConnectionsService;
  let health: ConnectionHealthService;
  let crypto: CryptoService;
  const stamp = Date.now();
  let workspaceId = "";
  let clientId = "";
  let platformId = "";
  let userId = "";
  const ctx = () => ({
    userId,
    email: "c@teste.dev",
    workspaceId,
    role: "OWNER" as const,
    clientAccountIds: [],
    isAdmin: true,
  });

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(BlueskyAdapter)
      .useValue(fakeBluesky)
      .compile();
    app = moduleRef.createNestApplication();
    await app.init();
    connections = app.get(ConnectionsService);
    health = app.get(ConnectionHealthService);
    crypto = app.get(CryptoService);

    const workspace = await prisma.workspace.findUniqueOrThrow({
      where: { slug: "default" },
    });
    workspaceId = workspace.id;
    const platform = await prisma.socialPlatform.findUniqueOrThrow({
      where: { key: "bluesky" },
    });
    platformId = platform.id;
    const client = await prisma.clientAccount.create({
      data: { workspaceId, name: `Conn Client ${stamp}` },
    });
    clientId = client.id;

    // An OWNER member must exist so reauth notifications have a recipient.
    // The test creates it instead of relying on pre-existing (dev/seed) data.
    const user = await prisma.user.create({
      data: {
        email: `conn_${stamp}@teste.dev`,
        name: "Conn Admin",
        passwordHash: "x",
        workspaceMemberships: { create: { workspaceId, role: "OWNER" } },
      },
    });
    userId = user.id;
  });

  afterAll(async () => {
    await prisma.notification.deleteMany({ where: { userId } });
    await prisma.workspaceMember.deleteMany({ where: { userId } });
    await prisma.clientAccount.deleteMany({ where: { id: clientId } });
    await prisma.user.deleteMany({ where: { id: userId } });
    await app.close();
    await prisma.$disconnect();
  });

  async function makeConnection(creds: object, suffix: string) {
    return prisma.socialConnection.create({
      data: {
        workspaceId,
        clientAccountId: clientId,
        platformId,
        externalId: `did:fake:${stamp}:${suffix}`,
        encryptedCredentials: crypto.encrypt(JSON.stringify(creds)),
        status: ConnectionStatus.CONNECTED,
      },
    });
  }

  it("connects a token platform and lists it", async () => {
    const dto = await connections.connect(ctx(), clientId, {
      platformKey: "bluesky",
      handle: "me.bsky.social",
      appPassword: "pw",
    });
    expect(dto.status).toBe("CONNECTED");
    expect(dto.platformKey).toBe("bluesky");

    const list = await connections.listForClient(ctx(), clientId);
    expect(list.some((c: { id: string }) => c.id === dto.id)).toBe(true);
  });

  it("offers the destinations and stores only the chosen one", async () => {
    const input = { platformKey: "bluesky", handle: "many", appPassword: "pw" };
    const before = await connections.listForClient(ctx(), clientId);
    await expect(connections.connect(ctx(), clientId, input)).rejects.toMatchObject({
      status: 409,
      response: {
        code: "DESTINATION_REQUIRED",
        details: {
          destinations: [
            { id: "d1", name: "One" },
            { id: "d2", name: "Two" },
          ],
        },
      },
    });
    // Nothing is stored until the user chooses.
    expect(await connections.listForClient(ctx(), clientId)).toHaveLength(before.length);

    const dto = await connections.connect(ctx(), clientId, { ...input, destinationId: "d2" });
    expect(dto.externalId).toBe("d2");
  });

  it("rejects connecting a disabled platform", async () => {
    await expect(
      connections.connect(ctx(), clientId, {
        platformKey: "meta_facebook",
        handle: "x",
        appPassword: "y",
      }),
    ).rejects.toThrow();
  });

  it("disconnects a connection", async () => {
    const conn = await makeConnection({ good: true }, "disc");
    await expect(
      connections.disconnect(ctx(), clientId, conn.id),
    ).resolves.toEqual({ success: true });
  });

  it("marks a valid connection CONNECTED", async () => {
    const conn = await makeConnection({ good: true }, "ok");
    const dto = await connections.verify(ctx(), clientId, conn.id);
    expect(dto.status).toBe(ConnectionStatus.CONNECTED);
  });

  it("marks an invalid connection NEEDS_REAUTH", async () => {
    const conn = await makeConnection({ bad: true }, "bad");
    const dto = await connections.verify(ctx(), clientId, conn.id);
    expect(dto.status).toBe(ConnectionStatus.NEEDS_REAUTH);
  });

  it("verify() persists a rotated session returned by reverify", async () => {
    const conn = await makeConnection({ good: true, rotate: true }, "rotate");
    const before = conn.encryptedCredentials;
    const dto = await connections.verify(ctx(), clientId, conn.id);
    expect(dto.status).toBe(ConnectionStatus.CONNECTED);

    const after = await prisma.socialConnection.findUniqueOrThrow({
      where: { id: conn.id },
    });
    expect(after.encryptedCredentials).not.toBe(before);
    expect(crypto.decrypt(after.encryptedCredentials!)).toContain("rotatedAt");
  });

  it("health check persists a rotated session (self-heal)", async () => {
    const conn = await makeConnection({ good: true, rotate: true }, "heal");
    const before = conn.encryptedCredentials;
    const withPlatform = await prisma.socialConnection.findUniqueOrThrow({
      where: { id: conn.id },
      include: { platform: true },
    });

    const ok = await health.checkConnection(withPlatform);
    expect(ok).toBe(true);

    const after = await prisma.socialConnection.findUniqueOrThrow({
      where: { id: conn.id },
    });
    expect(after.status).toBe(ConnectionStatus.CONNECTED);
    expect(after.encryptedCredentials).not.toBe(before);
    expect(crypto.decrypt(after.encryptedCredentials!)).toContain("rotatedAt");
  });

  it("health check flags an expired connection and notifies", async () => {
    const conn = await makeConnection({ bad: true }, "health");
    const withPlatform = await prisma.socialConnection.findUniqueOrThrow({
      where: { id: conn.id },
      include: { platform: true },
    });

    const ok = await health.checkConnection(withPlatform);
    expect(ok).toBe(false);

    const updated = await prisma.socialConnection.findUniqueOrThrow({
      where: { id: conn.id },
    });
    expect(updated.status).toBe(ConnectionStatus.NEEDS_REAUTH);

    const notifs = await prisma.notification.findMany({
      where: { type: "connection.reauth" },
    });
    expect(
      notifs.some(
        (n) => (n.payload as { connectionId?: string })?.connectionId === conn.id,
      ),
    ).toBe(true);
  });

  it("health check keeps a valid connection CONNECTED", async () => {
    const conn = await makeConnection({ good: true }, "health-ok");
    const withPlatform = await prisma.socialConnection.findUniqueOrThrow({
      where: { id: conn.id },
      include: { platform: true },
    });
    const ok = await health.checkConnection(withPlatform);
    expect(ok).toBe(true);
    const updated = await prisma.socialConnection.findUniqueOrThrow({
      where: { id: conn.id },
    });
    expect(updated.status).toBe(ConnectionStatus.CONNECTED);
  });
});
