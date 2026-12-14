import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
} from "@nestjs/common";
import { InjectQueue } from "@nestjs/bullmq";
import { Queue } from "bullmq";
import { PostStatus, PostTargetStatus, type Prisma } from "@shl/database";
import type { CreateArticleInput } from "@shl/validation";
import { PrismaService } from "../prisma/prisma.service";
import { AdapterRegistry } from "../integrations/adapter.registry";
import { CryptoService } from "../integrations/crypto.service";
import { MediaSigningService } from "../media/media-signing.service";
import { NotificationsService } from "../notifications/notifications.service";
import type { AuthContext } from "../auth/auth.types";

export const ARTICLE_QUEUE = "article-publish";

type ArticleWithTargets = Prisma.ArticleGetPayload<{
  include: {
    targets: { include: { connection: { include: { platform: true } } } };
    cover: true;
  };
}>;

@Injectable()
export class ArticlesService {
  private readonly logger = new Logger("ArticlesService");

  constructor(
    private readonly prisma: PrismaService,
    private readonly registry: AdapterRegistry,
    private readonly crypto: CryptoService,
    private readonly mediaSigning: MediaSigningService,
    private readonly notifications: NotificationsService,
    @InjectQueue(ARTICLE_QUEUE) private readonly queue: Queue,
  ) {}

  // Each connection must belong to this client AND its platform must support
  // article publishing (the adapter implements publishArticle). The cover asset,
  // when given, must belong to the client too.
  private async resolveTargets(
    ctx: AuthContext,
    clientId: string,
    connectionIds: string[],
    coverMediaId?: string,
  ) {
    const connections = await this.prisma.socialConnection.findMany({
      where: {
        id: { in: connectionIds },
        clientAccountId: clientId,
        workspaceId: ctx.workspaceId,
        deletedAt: null,
      },
      include: { platform: true },
    });
    if (connections.length !== connectionIds.length) {
      throw new BadRequestException({
        code: "INVALID_CONNECTIONS",
        message: "One or more connections do not belong to this client",
      });
    }
    for (const c of connections) {
      const adapter = this.registry.has(c.platform.key)
        ? this.registry.get(c.platform.key)
        : null;
      if (!adapter?.publishArticle) {
        throw new BadRequestException({
          code: "NOT_AN_ARTICLE_PLATFORM",
          message: `${c.platform.name} does not publish articles`,
        });
      }
    }
    if (coverMediaId) {
      const asset = await this.prisma.mediaAsset.findFirst({
        where: {
          id: coverMediaId,
          clientAccountId: clientId,
          workspaceId: ctx.workspaceId,
          deletedAt: null,
        },
      });
      if (!asset) {
        throw new BadRequestException({
          code: "INVALID_MEDIA",
          message: "The cover does not belong to this client",
        });
      }
    }
    return connections;
  }

  async createArticle(ctx: AuthContext, clientId: string, input: CreateArticleInput) {
    const connections = await this.resolveTargets(
      ctx,
      clientId,
      input.connectionIds,
      input.coverMediaId,
    );

    const scheduledAt = input.scheduledAt ? new Date(input.scheduledAt) : null;
    const isScheduled =
      !input.draft && scheduledAt !== null && scheduledAt.getTime() > Date.now() + 5000;
    const status = input.draft
      ? PostStatus.DRAFT
      : isScheduled
        ? PostStatus.SCHEDULED
        : PostStatus.QUEUED;
    const targetStatus = input.draft
      ? PostTargetStatus.DRAFT
      : isScheduled
        ? PostTargetStatus.SCHEDULED
        : PostTargetStatus.QUEUED;

    const article = await this.prisma.article.create({
      data: {
        workspaceId: ctx.workspaceId,
        clientAccountId: clientId,
        authorId: ctx.userId,
        status,
        title: input.title,
        bodyMarkdown: input.bodyMarkdown,
        tags: input.tags,
        canonicalUrl: input.canonicalUrl || null,
        coverMediaId: input.coverMediaId ?? null,
        scheduledAt: isScheduled ? scheduledAt : null,
        targets: {
          create: connections.map((c) => ({
            connectionId: c.id,
            status: targetStatus,
            scheduledAt: isScheduled ? scheduledAt : null,
          })),
        },
      },
      include: { targets: true },
    });

    if (!input.draft) {
      const delay = isScheduled ? Math.max(0, scheduledAt!.getTime() - Date.now()) : 0;
      for (const target of article.targets) {
        await this.enqueueTarget(target.id, delay);
      }
    }
    return this.getArticle(ctx, clientId, article.id);
  }

  // Edit a DRAFT article: replace content and targets. Only drafts are editable.
  async updateArticle(
    ctx: AuthContext,
    clientId: string,
    articleId: string,
    input: CreateArticleInput,
  ) {
    const existing = await this.prisma.article.findFirst({
      where: { id: articleId, clientAccountId: clientId, workspaceId: ctx.workspaceId },
    });
    if (!existing) {
      throw new NotFoundException({ code: "ARTICLE_NOT_FOUND", message: "Article not found" });
    }
    if (existing.status !== PostStatus.DRAFT) {
      throw new BadRequestException({
        code: "NOT_A_DRAFT",
        message: "Only drafts can be edited",
      });
    }
    const connections = await this.resolveTargets(
      ctx,
      clientId,
      input.connectionIds,
      input.coverMediaId,
    );
    await this.prisma.articleTarget.deleteMany({ where: { articleId } });
    await this.prisma.article.update({
      where: { id: articleId },
      data: {
        title: input.title,
        bodyMarkdown: input.bodyMarkdown,
        tags: input.tags,
        canonicalUrl: input.canonicalUrl || null,
        coverMediaId: input.coverMediaId ?? null,
        targets: {
          create: connections.map((c) => ({
            connectionId: c.id,
            status: PostTargetStatus.DRAFT,
          })),
        },
      },
    });
    return this.getArticle(ctx, clientId, articleId);
  }

  async publishNow(ctx: AuthContext, clientId: string, articleId: string) {
    const article = await this.prisma.article.findFirst({
      where: { id: articleId, clientAccountId: clientId, workspaceId: ctx.workspaceId },
      include: { targets: true },
    });
    if (!article) {
      throw new NotFoundException({ code: "ARTICLE_NOT_FOUND", message: "Article not found" });
    }
    const pending = article.targets.filter(
      (t) =>
        t.status === PostTargetStatus.DRAFT || t.status === PostTargetStatus.SCHEDULED,
    );
    for (const t of pending) {
      await this.prisma.articleTarget.update({
        where: { id: t.id },
        data: { status: PostTargetStatus.QUEUED, scheduledAt: null },
      });
      await this.enqueueTarget(t.id);
    }
    await this.prisma.article.update({
      where: { id: articleId },
      data: { status: PostStatus.QUEUED, scheduledAt: null },
    });
    return this.getArticle(ctx, clientId, articleId);
  }

  async cancelArticle(ctx: AuthContext, clientId: string, articleId: string) {
    const article = await this.prisma.article.findFirst({
      where: { id: articleId, clientAccountId: clientId, workspaceId: ctx.workspaceId },
      include: { targets: true },
    });
    if (!article) {
      throw new NotFoundException({ code: "ARTICLE_NOT_FOUND", message: "Article not found" });
    }
    for (const t of article.targets) {
      if (
        t.status === PostTargetStatus.SCHEDULED ||
        t.status === PostTargetStatus.QUEUED ||
        t.status === PostTargetStatus.DRAFT
      ) {
        await this.queue.remove(t.id).catch(() => undefined);
        await this.prisma.articleTarget.update({
          where: { id: t.id },
          data: { status: PostTargetStatus.CANCELLED },
        });
      }
    }
    await this.prisma.article.update({
      where: { id: articleId },
      data: { status: PostStatus.CANCELLED },
    });
    return this.getArticle(ctx, clientId, articleId);
  }

  private async enqueueTarget(targetId: string, delay = 0): Promise<void> {
    await this.queue.add(
      "publish-article-target",
      { targetId },
      {
        jobId: targetId,
        delay,
        attempts: 3,
        backoff: { type: "exponential", delay: 2000 },
        removeOnComplete: true,
        removeOnFail: false,
      },
    );
  }

  // Called by the BullMQ worker (or directly in tests). Publishes ONE target.
  async processTarget(targetId: string): Promise<void> {
    const target = await this.prisma.articleTarget.findUnique({
      where: { id: targetId },
      include: {
        article: { include: { cover: true } },
        connection: { include: { platform: true } },
      },
    });
    if (!target) return;
    if (
      target.externalId ||
      target.status === PostTargetStatus.PUBLISHED ||
      target.status === PostTargetStatus.CANCELLED
    ) {
      return;
    }

    await this.prisma.articleTarget.update({
      where: { id: targetId },
      data: { status: PostTargetStatus.PROCESSING },
    });

    const conn = target.connection;
    if (conn.deletedAt || !conn.encryptedCredentials) {
      await this.failTarget(targetId, "Connection unavailable");
      await this.notifyFailure(target, conn.platform.key);
      await this.reconcile(target.articleId);
      return;
    }

    let result;
    try {
      const adapter = this.registry.get(conn.platform.key);
      if (!adapter.publishArticle) {
        await this.failTarget(targetId, `${conn.platform.name} does not publish articles`);
        await this.reconcile(target.articleId);
        return;
      }
      const credentials = this.crypto.decrypt(conn.encryptedCredentials);
      const coverImageUrl = this.coverUrl(target.article.coverMediaId);
      result = await adapter.publishArticle(
        { externalId: conn.externalId, credentials },
        {
          title: target.article.title,
          bodyMarkdown: target.article.bodyMarkdown,
          tags: target.article.tags,
          canonicalUrl: target.article.canonicalUrl ?? undefined,
          coverImageUrl,
          published: true,
        },
      );
    } catch (err) {
      this.logger.error(`Article publish failed for target ${targetId}: ${String(err)}`);
      await this.failTarget(targetId, err instanceof Error ? err.message : "Failed to publish");
      await this.notifyFailure(target, conn.platform.key);
      await this.reconcile(target.articleId);
      return;
    }

    if (result.status === "PUBLISHED") {
      await this.prisma.articleTarget.update({
        where: { id: targetId },
        data: {
          status: PostTargetStatus.PUBLISHED,
          externalId: result.externalId ?? null,
          externalUrl: result.externalUrl ?? null,
          publishedAt: new Date(),
          error: null,
        },
      });
    } else if (result.status === "REQUIRES_MANUAL_ACTION") {
      await this.prisma.articleTarget.update({
        where: { id: targetId },
        data: { status: PostTargetStatus.REQUIRES_MANUAL_ACTION, error: result.error ?? null },
      });
    } else {
      await this.failTarget(targetId, result.error ?? "Failed to publish");
      await this.notifyFailure(target, conn.platform.key);
    }
    await this.reconcile(target.articleId);
  }

  // Signed, short-lived public URL to the cover asset (dev.to fetches it by URL).
  private coverUrl(coverMediaId: string | null): string | undefined {
    if (!coverMediaId) return undefined;
    const base = (process.env.PUBLIC_MEDIA_BASE_URL ?? "").replace(/\/+$/, "");
    if (!base) return undefined;
    const { exp, sig } = this.mediaSigning.sign(coverMediaId);
    return `${base}/public/media/${coverMediaId}?exp=${exp}&sig=${sig}`;
  }

  private async notifyFailure(
    target: { articleId: string; article: { workspaceId: string; authorId: string | null } },
    platformKey: string,
  ): Promise<void> {
    await this.notifications.notify(
      target.article.workspaceId,
      target.article.authorId,
      "post.failed",
      { articleId: target.articleId, platform: platformKey },
    );
  }

  private async failTarget(targetId: string, message: string): Promise<void> {
    await this.prisma.articleTarget.update({
      where: { id: targetId },
      data: { status: PostTargetStatus.FAILED, error: message },
    });
  }

  private async reconcile(articleId: string): Promise<void> {
    const targets = await this.prisma.articleTarget.findMany({ where: { articleId } });
    const statuses = targets.map((t) => t.status);
    const allPublished = statuses.every((s) => s === PostTargetStatus.PUBLISHED);
    const anyPublished = statuses.some((s) => s === PostTargetStatus.PUBLISHED);
    const allDone = statuses.every(
      (s) =>
        s === PostTargetStatus.FAILED ||
        s === PostTargetStatus.CANCELLED ||
        s === PostTargetStatus.PUBLISHED ||
        s === PostTargetStatus.REQUIRES_MANUAL_ACTION,
    );
    let status: PostStatus;
    if (allPublished) status = PostStatus.PUBLISHED;
    else if (anyPublished) status = PostStatus.PARTIALLY_PUBLISHED;
    else if (allDone) status = PostStatus.FAILED;
    else status = PostStatus.PROCESSING;

    await this.prisma.article.update({
      where: { id: articleId },
      data: {
        status,
        ...(status === PostStatus.PUBLISHED ? { publishedAt: new Date() } : {}),
      },
    });
  }

  async getArticle(ctx: AuthContext, clientId: string, articleId: string) {
    const article = await this.prisma.article.findFirst({
      where: { id: articleId, clientAccountId: clientId, workspaceId: ctx.workspaceId },
      include: {
        targets: { include: { connection: { include: { platform: true } } } },
        cover: true,
      },
    });
    if (!article) {
      throw new NotFoundException({ code: "ARTICLE_NOT_FOUND", message: "Article not found" });
    }
    return this.toDto(article);
  }

  async listArticles(ctx: AuthContext, clientId: string, filter?: string) {
    const statusFilter: Prisma.ArticleWhereInput =
      filter === "scheduled"
        ? { status: PostStatus.SCHEDULED }
        : filter === "draft"
          ? { status: PostStatus.DRAFT }
          : filter === "published"
            ? { status: { in: [PostStatus.PUBLISHED, PostStatus.PARTIALLY_PUBLISHED] } }
            : filter === "failed"
              ? { status: PostStatus.FAILED }
              : {};
    const articles = await this.prisma.article.findMany({
      where: {
        clientAccountId: clientId,
        workspaceId: ctx.workspaceId,
        deletedAt: null,
        ...statusFilter,
      },
      include: {
        targets: { include: { connection: { include: { platform: true } } } },
        cover: true,
      },
      orderBy: { createdAt: "desc" },
      take: 50,
    });
    return articles.map((a) => this.toDto(a));
  }

  private toDto(article: ArticleWithTargets) {
    return {
      id: article.id,
      title: article.title,
      bodyMarkdown: article.bodyMarkdown,
      tags: article.tags,
      canonicalUrl: article.canonicalUrl,
      status: article.status,
      scheduledAt: article.scheduledAt,
      createdAt: article.createdAt,
      cover: article.cover
        ? {
            id: article.cover.id,
            url: `/api/clients/${article.clientAccountId}/media/${article.cover.id}/raw`,
          }
        : null,
      targets: article.targets.map((t) => ({
        id: t.id,
        status: t.status,
        connectionId: t.connectionId,
        platformKey: t.connection.platform.key,
        platformName: t.connection.platform.name,
        handle: t.connection.handle,
        externalUrl: t.externalUrl,
        error: t.error,
      })),
    };
  }
}
