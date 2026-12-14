import "../src/load-env";
import type { INestApplication } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import { prisma, PostStatus, PostTargetStatus } from "@shl/database";
import { AppModule } from "../src/app.module";
import { DevToAdapter } from "../src/integrations/adapters/devto.adapter";
import { CryptoService } from "../src/integrations/crypto.service";
import { ArticlesService } from "../src/articles/articles.service";
import type {
  ArticlePayload,
  ArticleResult,
  ConnectionRef,
} from "../src/integrations/platform-adapter";

// Fake dev.to adapter — proves the article publish status machine without network.
const fakeDevTo = {
  key: "dev_to",
  lastArticle: undefined as ArticlePayload | undefined,
  async connect() {
    return { externalId: "42", credentials: JSON.stringify({ apiKey: "k" }) };
  },
  async verify() {
    return true;
  },
  async publish() {
    return { status: "FAILED" as const, error: "article platform" };
  },
  async publishArticle(_ref: ConnectionRef, article: ArticlePayload): Promise<ArticleResult> {
    fakeDevTo.lastArticle = article;
    if (article.title.includes("FAIL")) {
      return { status: "FAILED", error: "falha simulada" };
    }
    return { status: "PUBLISHED", externalId: "99", externalUrl: "https://dev.to/x/99" };
  },
};

describe("Articles (e2e, fake dev.to adapter)", () => {
  let app: INestApplication;
  let articles: ArticlesService;
  const stamp = Date.now();
  let workspaceId = "";
  let userId = "";
  let clientId = "";
  let devConnId = "";
  let blueskyConnId = "";

  const ctx = () => ({
    userId,
    email: "art@teste.dev",
    workspaceId,
    role: "OWNER" as const,
    clientAccountIds: [],
    isAdmin: true,
  });

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(DevToAdapter)
      .useValue(fakeDevTo)
      .compile();
    app = moduleRef.createNestApplication();
    await app.init();

    articles = app.get(ArticlesService);
    const crypto = app.get(CryptoService);

    const workspace = await prisma.workspace.findUniqueOrThrow({ where: { slug: "default" } });
    workspaceId = workspace.id;
    const devPlatform = await prisma.socialPlatform.findUniqueOrThrow({ where: { key: "dev_to" } });
    const bsky = await prisma.socialPlatform.findUniqueOrThrow({ where: { key: "bluesky" } });

    const user = await prisma.user.create({
      data: {
        email: `art_${stamp}@teste.dev`,
        name: "Art",
        passwordHash: "x",
        workspaceMemberships: { create: { workspaceId, role: "OWNER" } },
      },
    });
    userId = user.id;
    const client = await prisma.clientAccount.create({
      data: { workspaceId, name: `Art Client ${stamp}` },
    });
    clientId = client.id;

    const devConn = await prisma.socialConnection.create({
      data: {
        workspaceId,
        clientAccountId: clientId,
        platformId: devPlatform.id,
        externalId: `dev:${stamp}`,
        handle: "mydev",
        encryptedCredentials: crypto.encrypt(JSON.stringify({ apiKey: "k" })),
      },
    });
    devConnId = devConn.id;

    const blueskyConn = await prisma.socialConnection.create({
      data: {
        workspaceId,
        clientAccountId: clientId,
        platformId: bsky.id,
        externalId: `bsky:${stamp}`,
        handle: "me.bsky.social",
        encryptedCredentials: crypto.encrypt(JSON.stringify({ fake: true })),
      },
    });
    blueskyConnId = blueskyConn.id;
  });

  afterAll(async () => {
    await prisma.article.deleteMany({ where: { clientAccountId: clientId } });
    await prisma.socialConnection.deleteMany({ where: { clientAccountId: clientId } });
    await prisma.clientAccount.deleteMany({ where: { id: clientId } });
    await prisma.user.deleteMany({ where: { id: userId } });
    await app.close();
    await prisma.$disconnect();
  });

  it("saves a draft without enqueuing", async () => {
    const draft = await articles.createArticle(ctx(), clientId, {
      connectionIds: [devConnId],
      title: "My draft",
      bodyMarkdown: "# Hello",
      tags: ["javascript"],
      draft: true,
    });
    expect(draft.status).toBe(PostStatus.DRAFT);
    expect(draft.targets[0]?.status).toBe(PostTargetStatus.DRAFT);
    await articles.cancelArticle(ctx(), clientId, draft.id);
  });

  it("rejects a non-article platform (Bluesky)", async () => {
    await expect(
      articles.createArticle(ctx(), clientId, {
        connectionIds: [blueskyConnId],
        title: "Nope",
        bodyMarkdown: "x",
        tags: [],
        draft: true,
      }),
    ).rejects.toThrow();
  });

  // A draft target is not enqueued, so processing it directly is deterministic
  // (no BullMQ worker racing the direct call).
  it("publishes an article end to end (→ PUBLISHED, external URL)", async () => {
    const article = await articles.createArticle(ctx(), clientId, {
      connectionIds: [devConnId],
      title: "Real article",
      bodyMarkdown: "## Body",
      tags: ["webdev", "ai"],
      canonicalUrl: "https://mysite.com/post",
      draft: true,
    });
    const targetId = article.targets[0]!.id;
    await articles.processTarget(targetId);

    const target = await prisma.articleTarget.findUniqueOrThrow({ where: { id: targetId } });
    expect(target.status).toBe(PostTargetStatus.PUBLISHED);
    expect(target.externalUrl).toBe("https://dev.to/x/99");
    expect(fakeDevTo.lastArticle?.canonicalUrl).toBe("https://mysite.com/post");

    const fresh = await prisma.article.findUniqueOrThrow({ where: { id: article.id } });
    expect(fresh.status).toBe(PostStatus.PUBLISHED);
  });

  it("marks a target FAILED without crashing the article", async () => {
    const article = await articles.createArticle(ctx(), clientId, {
      connectionIds: [devConnId],
      title: "this will FAIL",
      bodyMarkdown: "x",
      tags: [],
      draft: true,
    });
    const targetId = article.targets[0]!.id;
    await articles.processTarget(targetId);

    const target = await prisma.articleTarget.findUniqueOrThrow({ where: { id: targetId } });
    expect(target.status).toBe(PostTargetStatus.FAILED);
    const fresh = await prisma.article.findUniqueOrThrow({ where: { id: article.id } });
    expect(fresh.status).toBe(PostStatus.FAILED);
  });

  it("publishNow queues a draft's targets", async () => {
    const draft = await articles.createArticle(ctx(), clientId, {
      connectionIds: [devConnId],
      title: "To publish now",
      bodyMarkdown: "x",
      tags: [],
      draft: true,
    });
    const res = await articles.publishNow(ctx(), clientId, draft.id);
    expect([PostStatus.QUEUED, PostStatus.PUBLISHED]).toContain(res.status);
  });

  it("edits a draft and rejects editing a non-draft", async () => {
    const draft = await articles.createArticle(ctx(), clientId, {
      connectionIds: [devConnId],
      title: "before",
      bodyMarkdown: "a",
      tags: [],
      draft: true,
    });
    const edited = await articles.updateArticle(ctx(), clientId, draft.id, {
      connectionIds: [devConnId],
      title: "after",
      bodyMarkdown: "b",
      tags: ["edited"],
      draft: true,
    });
    expect(edited.title).toBe("after");

    await articles.cancelArticle(ctx(), clientId, draft.id);
    await expect(
      articles.updateArticle(ctx(), clientId, draft.id, {
        connectionIds: [devConnId],
        title: "too late",
        bodyMarkdown: "c",
        tags: [],
        draft: true,
      }),
    ).rejects.toThrow();
  });
});
