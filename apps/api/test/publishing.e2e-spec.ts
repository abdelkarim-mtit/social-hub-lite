import "../src/load-env";
import type { INestApplication } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import { prisma, PostStatus, PostTargetStatus } from "@shl/database";
import { AppModule } from "../src/app.module";
import { BlueskyAdapter } from "../src/integrations/adapters/bluesky.adapter";
import { CryptoService } from "../src/integrations/crypto.service";
import { StorageService } from "../src/storage/storage.service";
import { PublishingService } from "../src/publishing/publishing.service";
import type {
  ConnectionRef,
  PublishPayload,
  PublishResult,
} from "../src/integrations/platform-adapter";

// Fake Bluesky adapter — proves the publish status machine without real network.
// Captures the last payload so tests can assert media was passed through.
const fakeBluesky = {
  key: "bluesky",
  maxImages: 1,
  lastPublish: undefined as PublishPayload | undefined,
  async connect() {
    return { externalId: "did:fake", credentials: JSON.stringify({ fake: true }) };
  },
  async verify() {
    return true;
  },
  async publish(_ref: ConnectionRef, payload: PublishPayload): Promise<PublishResult> {
    fakeBluesky.lastPublish = payload;
    if (payload.text.includes("FAIL")) {
      return { status: "FAILED", error: "falha simulada" };
    }
    if (payload.text.includes("MANUAL")) {
      return { status: "REQUIRES_MANUAL_ACTION", error: "requer ação manual" };
    }
    return {
      status: "PUBLISHED",
      externalId: "at://did:fake/post/abc",
      // Simulate a session rotation the service must persist.
      ...(payload.text.includes("ROTATE")
        ? { credentials: JSON.stringify({ rotated: true }) }
        : {}),
    };
  },
};

describe("Publishing (e2e, fake adapter)", () => {
  let app: INestApplication;
  let publishing: PublishingService;
  const stamp = Date.now();
  let workspaceId = "";
  let userId = "";
  let clientId = "";
  let connectionId = "";

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(BlueskyAdapter)
      .useValue(fakeBluesky)
      .compile();
    app = moduleRef.createNestApplication();
    await app.init();

    publishing = app.get(PublishingService);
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
        email: `pub_${stamp}@teste.dev`,
        name: "Pub",
        passwordHash: "x",
        workspaceMemberships: { create: { workspaceId, role: "OWNER" } },
      },
    });
    userId = user.id;

    const client = await prisma.clientAccount.create({
      data: { workspaceId, name: `Pub Client ${stamp}` },
    });
    clientId = client.id;

    const connection = await prisma.socialConnection.create({
      data: {
        workspaceId,
        clientAccountId: clientId,
        platformId: platform.id,
        externalId: `did:fake:${stamp}`,
        handle: "fake.bsky.social",
        encryptedCredentials: crypto.encrypt(JSON.stringify({ fake: true })),
      },
    });
    connectionId = connection.id;
  });

  afterAll(async () => {
    await prisma.post.deleteMany({ where: { clientAccountId: clientId } });
    await prisma.clientAccount.deleteMany({ where: { id: clientId } });
    await prisma.user.deleteMany({ where: { id: userId } });
    await app.close();
    await prisma.$disconnect();
  });

  async function makeTarget(text: string) {
    const post = await prisma.post.create({
      data: {
        workspaceId,
        clientAccountId: clientId,
        authorId: userId,
        type: "TEXT",
        status: PostStatus.QUEUED,
        body: text,
        targets: {
          create: { connectionId, status: PostTargetStatus.QUEUED },
        },
      },
      include: { targets: true },
    });
    return { postId: post.id, targetId: post.targets[0]!.id };
  }

  it("publishes a target end to end (QUEUED → PUBLISHED)", async () => {
    const { postId, targetId } = await makeTarget("olá mundo");
    await publishing.processTarget(targetId);

    const target = await prisma.postTarget.findUniqueOrThrow({ where: { id: targetId } });
    expect(target.status).toBe(PostTargetStatus.PUBLISHED);
    expect(target.externalId).toBe("at://did:fake/post/abc");

    const post = await prisma.post.findUniqueOrThrow({ where: { id: postId } });
    expect(post.status).toBe(PostStatus.PUBLISHED);
  });

  it("persists rotated credentials returned by the adapter after publish", async () => {
    const crypto = app.get(CryptoService);
    const before = await prisma.socialConnection.findUniqueOrThrow({
      where: { id: connectionId },
    });
    const { targetId } = await makeTarget("post normal ROTATE");
    await publishing.processTarget(targetId);

    const after = await prisma.socialConnection.findUniqueOrThrow({
      where: { id: connectionId },
    });
    expect(after.encryptedCredentials).not.toBe(before.encryptedCredentials);
    expect(crypto.decrypt(after.encryptedCredentials!)).toBe(
      JSON.stringify({ rotated: true }),
    );
  });

  it("marks a target REQUIRES_MANUAL_ACTION", async () => {
    const { targetId } = await makeTarget("precisa MANUAL");
    await publishing.processTarget(targetId);
    const target = await prisma.postTarget.findUniqueOrThrow({ where: { id: targetId } });
    expect(target.status).toBe(PostTargetStatus.REQUIRES_MANUAL_ACTION);
  });

  it("publishNow queues a draft immediately", async () => {
    const ctx = {
      userId,
      email: "pub@teste.dev",
      workspaceId,
      role: "OWNER" as const,
      clientAccountIds: [],
      isAdmin: true,
    };
    const post = await publishing.createPost(ctx, clientId, {
      connectionIds: [connectionId],
      text: "publicar já",
      mediaIds: [],
      draft: true,
    });
    const res = await publishing.publishNow(ctx, clientId, post.id);
    expect([PostStatus.QUEUED, PostStatus.PUBLISHED]).toContain(res.status);
  });

  it("marks a target FAILED without crashing the post", async () => {
    const { postId, targetId } = await makeTarget("this will FAIL");
    await publishing.processTarget(targetId);

    const target = await prisma.postTarget.findUniqueOrThrow({ where: { id: targetId } });
    expect(target.status).toBe(PostTargetStatus.FAILED);
    expect(target.error).toContain("simulada");

    const post = await prisma.post.findUniqueOrThrow({ where: { id: postId } });
    expect(post.status).toBe(PostStatus.FAILED);
  });

  it("passes attached media through to the adapter", async () => {
    const storage = app.get(StorageService);
    const key = `${clientId}/media-test.png`;
    await storage.save(key, Buffer.from([0x89, 0x50, 0x4e, 0x47]));
    const asset = await prisma.mediaAsset.create({
      data: {
        workspaceId,
        clientAccountId: clientId,
        type: "IMAGE",
        storageKey: key,
        fileName: "t.png",
        mimeType: "image/png",
        sizeBytes: 4,
      },
    });
    const post = await prisma.post.create({
      data: {
        workspaceId,
        clientAccountId: clientId,
        authorId: userId,
        type: "IMAGE",
        status: PostStatus.QUEUED,
        body: "com imagem",
        targets: { create: { connectionId, status: PostTargetStatus.QUEUED } },
        media: { create: { mediaId: asset.id, order: 0 } },
      },
      include: { targets: true },
    });

    await publishing.processTarget(post.targets[0]!.id);

    expect(fakeBluesky.lastPublish?.media?.length).toBe(1);
    expect(fakeBluesky.lastPublish?.media?.[0]?.mimeType).toBe("image/png");
    const target = await prisma.postTarget.findUniqueOrThrow({
      where: { id: post.targets[0]!.id },
    });
    expect(target.status).toBe(PostTargetStatus.PUBLISHED);
  });

  it("saves a draft without enqueuing", async () => {
    const ctx = {
      userId,
      email: "pub@teste.dev",
      workspaceId,
      role: "OWNER" as const,
      clientAccountIds: [],
      isAdmin: true,
    };
    const post = await publishing.createPost(ctx, clientId, {
      connectionIds: [connectionId],
      text: "rascunho",
      mediaIds: [],
      draft: true,
    });
    expect(post.status).toBe(PostStatus.DRAFT);
    expect(post.targets[0]?.status).toBe(PostTargetStatus.DRAFT);

    const cancelled = await publishing.cancelPost(ctx, clientId, post.id);
    expect(cancelled.status).toBe(PostStatus.CANCELLED);
  });

  it("stores a per-connection caption override on the target", async () => {
    const ctx = {
      userId,
      email: "pub@teste.dev",
      workspaceId,
      role: "OWNER" as const,
      clientAccountIds: [],
      isAdmin: true,
    };
    const post = await publishing.createPost(ctx, clientId, {
      connectionIds: [connectionId],
      text: "texto base",
      mediaIds: [],
      draft: true,
      captions: [{ connectionId, text: "legenda só do Bluesky" }],
    });
    const target = await prisma.postTarget.findFirstOrThrow({
      where: { postId: post.id },
    });
    expect(target.caption).toBe("legenda só do Bluesky");

    await publishing.cancelPost(ctx, clientId, post.id);
  });

  it("edits a draft (text + caption) and rejects editing a non-draft", async () => {
    const ctx = {
      userId,
      email: "pub@teste.dev",
      workspaceId,
      role: "OWNER" as const,
      clientAccountIds: [],
      isAdmin: true,
    };
    const draft = await publishing.createPost(ctx, clientId, {
      connectionIds: [connectionId],
      text: "antes",
      mediaIds: [],
      draft: true,
    });

    const edited = await publishing.updateDraft(ctx, clientId, draft.id, {
      connectionIds: [connectionId],
      text: "depois",
      mediaIds: [],
      draft: true,
      captions: [{ connectionId, text: "legenda editada" }],
    });
    expect(edited.text).toBe("depois");
    expect(edited.status).toBe(PostStatus.DRAFT);

    const target = await prisma.postTarget.findFirstOrThrow({
      where: { postId: draft.id },
    });
    expect(target.caption).toBe("legenda editada");

    // Promote to a non-draft and confirm it can no longer be edited.
    await publishing.cancelPost(ctx, clientId, draft.id);
    await expect(
      publishing.updateDraft(ctx, clientId, draft.id, {
        connectionIds: [connectionId],
        text: "tarde demais",
        mediaIds: [],
        draft: true,
      }),
    ).rejects.toThrow();
  });

  it("enforces the platform text limit (Bluesky = 300)", async () => {
    const ctx = {
      userId,
      email: "pub@teste.dev",
      workspaceId,
      role: "OWNER" as const,
      clientAccountIds: [],
      isAdmin: true,
    };
    // 301 chars → over Bluesky's 300 limit.
    await expect(
      publishing.createPost(ctx, clientId, {
        connectionIds: [connectionId],
        text: "a".repeat(301),
        mediaIds: [],
        draft: true,
      }),
    ).rejects.toThrow();

    // Exactly 300 → accepted.
    const ok = await publishing.createPost(ctx, clientId, {
      connectionIds: [connectionId],
      text: "a".repeat(300),
      mediaIds: [],
      draft: true,
    });
    expect(ok.status).toBe(PostStatus.DRAFT);
    await publishing.cancelPost(ctx, clientId, ok.id);
  });

  it("treats a near-future schedule (< 5s) as publish-now, not SCHEDULED", async () => {
    const ctx = {
      userId,
      email: "pub@teste.dev",
      workspaceId,
      role: "OWNER" as const,
      clientAccountIds: [],
      isAdmin: true,
    };
    const soon = new Date(Date.now() + 2000).toISOString();
    const post = await publishing.createPost(ctx, clientId, {
      connectionIds: [connectionId],
      text: "quase agora",
      mediaIds: [],
      draft: false,
      scheduledAt: soon,
    });
    // Inside the 5s window → queued immediately instead of parked as SCHEDULED.
    expect(post.status).toBe(PostStatus.QUEUED);
  });

  it("schedules a post and cancels it", async () => {
    const ctx = {
      userId,
      email: "pub@teste.dev",
      workspaceId,
      role: "OWNER" as const,
      clientAccountIds: [],
      isAdmin: true,
    };
    const future = new Date(Date.now() + 3600_000).toISOString();
    const post = await publishing.createPost(ctx, clientId, {
      connectionIds: [connectionId],
      text: "agendado",
      mediaIds: [],
      draft: false,
      scheduledAt: future,
    });
    expect(post.status).toBe(PostStatus.SCHEDULED);
    expect(post.targets[0]?.status).toBe(PostTargetStatus.SCHEDULED);

    const cancelled = await publishing.cancelPost(ctx, clientId, post.id);
    expect(cancelled.status).toBe(PostStatus.CANCELLED);
    expect(cancelled.targets[0]?.status).toBe(PostTargetStatus.CANCELLED);
  });

  it("is idempotent — processing a published target again is a no-op", async () => {
    const { targetId } = await makeTarget("uma vez só");
    await publishing.processTarget(targetId);
    const first = await prisma.postTarget.findUniqueOrThrow({ where: { id: targetId } });
    await publishing.processTarget(targetId); // again
    const second = await prisma.postTarget.findUniqueOrThrow({ where: { id: targetId } });
    expect(second.status).toBe(PostTargetStatus.PUBLISHED);
    expect(second.publishedAt?.getTime()).toBe(first.publishedAt?.getTime());
  });

  describe("media the network can't send", () => {
    const ctx = () => ({
      userId,
      email: "p@teste.dev",
      workspaceId,
      role: "OWNER" as const,
      clientAccountIds: [],
      isAdmin: true,
    });
    const makeAsset = async (mimeType: string, deletedAt: Date | null = null) => {
      const key = `${clientId}/${Math.random().toString(36).slice(2)}`;
      await app.get(StorageService).save(key, Buffer.from("x"));
      const asset = await prisma.mediaAsset.create({
        data: {
          workspaceId,
          clientAccountId: clientId,
          type: mimeType.startsWith("video/") ? "VIDEO" : "IMAGE",
          storageKey: key,
          fileName: "file",
          mimeType,
          sizeBytes: 1,
          deletedAt,
        },
      });
      return asset.id;
    };
    const post = (mediaIds: string[], draft: boolean) =>
      publishing.createPost(ctx(), clientId, {
        connectionIds: [connectionId],
        text: "with media",
        mediaIds,
        draft,
      });

    it("refuses to publish more images than the network receives", async () => {
      const ids = [await makeAsset("image/png"), await makeAsset("image/png")];
      const before = await prisma.post.count({ where: { clientAccountId: clientId } });
      await expect(post(ids, false)).rejects.toMatchObject({
        response: { code: "MEDIA_NOT_SUPPORTED" },
      });
      expect(await prisma.post.count({ where: { clientAccountId: clientId } })).toBe(before);
    });

    it("refuses videos", async () => {
      await expect(post([await makeAsset("video/mp4")], false)).rejects.toMatchObject({
        response: { code: "MEDIA_NOT_SUPPORTED" },
      });
    });

    it("keeps such a post as a draft but refuses to publish the draft", async () => {
      const ids = [await makeAsset("image/png"), await makeAsset("image/png")];
      const draft = await post(ids, true);
      await expect(
        publishing.publishNow(ctx(), clientId, draft.id),
      ).rejects.toMatchObject({ response: { code: "MEDIA_NOT_SUPPORTED" } });
      const after = await publishing.getPost(ctx(), clientId, draft.id);
      expect(after.status).toBe("DRAFT");
    });

    const processWith = async (mediaIds: string[]) => {
      const { postId, targetId } = await makeTarget("queued earlier");
      await prisma.postMedia.createMany({
        data: mediaIds.map((mediaId, order) => ({ postId, mediaId, order })),
      });
      fakeBluesky.lastPublish = undefined;
      await publishing.processTarget(targetId);
      expect(fakeBluesky.lastPublish).toBeUndefined(); // never reached the network
      return prisma.postTarget.findUniqueOrThrow({ where: { id: targetId } });
    };

    it("fails an already queued target instead of dropping images", async () => {
      const target = await processWith([
        await makeAsset("image/png"),
        await makeAsset("image/png"),
      ]);
      expect(target.status).toBe(PostTargetStatus.FAILED);
      expect(target.error).toContain("at most 1 image");
    });

    it("fails a target whose image was deleted after queueing", async () => {
      const target = await processWith([await makeAsset("image/png", new Date())]);
      expect(target.status).toBe(PostTargetStatus.FAILED);
      expect(target.error).toContain("deleted");
    });
  });
});
