import "../src/load-env";
import type { INestApplication } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import { prisma, ConversationStatus } from "@shl/database";
import { AppModule } from "../src/app.module";
import { BlueskyAdapter } from "../src/integrations/adapters/bluesky.adapter";
import { CryptoService } from "../src/integrations/crypto.service";
import { MessagingService } from "../src/messaging/messaging.service";
import { MessagingSyncService } from "../src/messaging/messaging-sync.service";

const sentAt = new Date();
const fakeBluesky = {
  key: "bluesky",
  async connect() {
    return { externalId: "did:fake", credentials: JSON.stringify({ fake: true }) };
  },
  async verify() {
    return true;
  },
  async publish() {
    return { status: "PUBLISHED" as const, externalId: "at://x" };
  },
  async fetchConversations() {
    return {
      conversations: [
        {
          externalId: "convo-1",
          contactName: "Fulano",
          contactHandle: "fulano.bsky.social",
          lastMessageAt: sentAt,
          messages: [
            {
              externalMessageId: "m1",
              direction: "INBOUND" as const,
              body: "oi, tudo bem?",
              sentAt,
            },
          ],
        },
      ],
      // Simulate a session rotation the sync must persist.
      credentials: JSON.stringify({ fake: true, rotated: true }),
    };
  },
  async sendMessage() {
    return { externalMessageId: "out-1", sentAt: new Date() };
  },
};

describe("Messaging (e2e, fake adapter)", () => {
  let app: INestApplication;
  let messaging: MessagingService;
  const stamp = Date.now();
  let workspaceId = "";
  let userId = "";
  let clientId = "";
  const ctx = () => ({
    userId,
    email: "msg@teste.dev",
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
    messaging = app.get(MessagingService);
    const crypto = app.get(CryptoService);

    const workspace = await prisma.workspace.findUniqueOrThrow({
      where: { slug: "default" },
    });
    workspaceId = workspace.id;
    const platform = await prisma.socialPlatform.findUniqueOrThrow({
      where: { key: "bluesky" },
    });
    const user = await prisma.user.create({
      data: {
        email: `msg_${stamp}@teste.dev`,
        name: "Msg",
        passwordHash: "x",
        workspaceMemberships: { create: { workspaceId, role: "OWNER" } },
      },
    });
    userId = user.id;
    const client = await prisma.clientAccount.create({
      data: { workspaceId, name: `Msg Client ${stamp}` },
    });
    clientId = client.id;
    await prisma.socialConnection.create({
      data: {
        workspaceId,
        clientAccountId: clientId,
        platformId: platform.id,
        externalId: `did:fake:${stamp}`,
        handle: "me.bsky.social",
        encryptedCredentials: crypto.encrypt(JSON.stringify({ fake: true })),
      },
    });
  });

  afterAll(async () => {
    await prisma.clientAccount.deleteMany({ where: { id: clientId } });
    await prisma.user.deleteMany({ where: { id: userId } });
    await app.close();
    await prisma.$disconnect();
  });

  it("syncs conversations and messages from the adapter", async () => {
    const r = await messaging.sync(ctx(), clientId);
    expect(r.conversations).toBe(1);
    const convos = await messaging.listConversations(ctx(), clientId);
    expect(convos.length).toBe(1);
    expect(convos[0]?.contactHandle).toContain("fulano");
  });

  it("persists a rotated session during sync (self-heal)", async () => {
    const crypto = app.get(CryptoService);
    const before = await prisma.socialConnection.findFirstOrThrow({
      where: { clientAccountId: clientId },
    });
    await messaging.sync(ctx(), clientId);
    const after = await prisma.socialConnection.findFirstOrThrow({
      where: { clientAccountId: clientId },
    });
    expect(after.encryptedCredentials).not.toBe(before.encryptedCredentials);
    expect(crypto.decrypt(after.encryptedCredentials!)).toContain("rotated");
  });

  it("auto-sync worker runs the loop over messaging-capable clients", async () => {
    const sync = app.get(MessagingSyncService);
    await (sync as unknown as { runOnce(): Promise<void> }).runOnce();
    const convos = await messaging.listConversations(ctx(), clientId);
    expect(convos.length).toBeGreaterThanOrEqual(1);
  });

  it("is idempotent — syncing again does not duplicate messages", async () => {
    await messaging.sync(ctx(), clientId);
    const count = await prisma.message.count({
      where: { connection: { clientAccountId: clientId } },
    });
    expect(count).toBe(1);
  });

  it("notifies recipients about new inbound messages", async () => {
    // The first sync imported one inbound message → a notification for the owner.
    const notifs = await prisma.notification.findMany({
      where: { userId, type: "message.new" },
    });
    expect(notifs.length).toBeGreaterThan(0);
  });

  it("replies, creating an outbound message", async () => {
    const convos = await messaging.listConversations(ctx(), clientId);
    const convoId = convos[0]!.id;
    const msg = await messaging.reply(ctx(), clientId, convoId, "claro, posso ajudar");
    expect(msg.direction).toBe("OUTBOUND");
    expect(msg.body).toBe("claro, posso ajudar");

    const all = await messaging.listMessages(ctx(), clientId, convoId);
    expect(all.length).toBe(2); // inbound + outbound
  });

  it("creates, lists and deletes quick replies", async () => {
    const qr = await messaging.createQuickReply(ctx(), clientId, {
      title: "Saudação",
      body: "Olá! Como posso ajudar?",
    });
    expect(qr.title).toBe("Saudação");
    const list = await messaging.listQuickReplies(ctx(), clientId);
    expect(list.some((q) => q.id === qr.id)).toBe(true);

    await messaging.deleteQuickReply(ctx(), clientId, qr.id);
    const after = await messaging.listQuickReplies(ctx(), clientId);
    expect(after.some((q) => q.id === qr.id)).toBe(false);
  });

  it("resolves a conversation and filters by status", async () => {
    const convos = await messaging.listConversations(ctx(), clientId);
    const convoId = convos[0]!.id;
    const updated = await messaging.setConversationStatus(
      ctx(),
      clientId,
      convoId,
      ConversationStatus.RESOLVED,
    );
    expect(updated.status).toBe(ConversationStatus.RESOLVED);

    const resolved = await messaging.listConversations(ctx(), clientId, "RESOLVED");
    expect(resolved.some((c) => c.id === convoId)).toBe(true);
    const open = await messaging.listConversations(ctx(), clientId, "OPEN");
    expect(open.some((c) => c.id === convoId)).toBe(false);
  });
});
