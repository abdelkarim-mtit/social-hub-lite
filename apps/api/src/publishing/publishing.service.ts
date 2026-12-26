import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
} from "@nestjs/common";
import { InjectQueue } from "@nestjs/bullmq";
import { Queue } from "bullmq";
import { PostStatus, PostTargetStatus, type Prisma } from "@shl/database";
import { DEFAULT_MAX_TEXT_LENGTH, type CreatePostInput } from "@shl/validation";
import { PrismaService } from "../prisma/prisma.service";
import { AdapterRegistry } from "../integrations/adapter.registry";
import { CryptoService } from "../integrations/crypto.service";
import { StorageService } from "../storage/storage.service";
import { NotificationsService } from "../notifications/notifications.service";
import { MediaSigningService } from "../media/media-signing.service";
import {
  describeMediaProblem,
  type PublishMedia,
} from "../integrations/platform-adapter";
import type { AuthContext } from "../auth/auth.types";

export const PUBLISH_QUEUE = "publish";

type PostWithTargets = Prisma.PostGetPayload<{
  include: {
    targets: { include: { connection: { include: { platform: true } } } };
    media: { include: { media: true } };
  };
}>;

@Injectable()
export class PublishingService {
  private readonly logger = new Logger("PublishingService");

  constructor(
    private readonly prisma: PrismaService,
    private readonly registry: AdapterRegistry,
    private readonly crypto: CryptoService,
    private readonly storage: StorageService,
    private readonly notifications: NotificationsService,
    private readonly mediaSigning: MediaSigningService,
    @InjectQueue(PUBLISH_QUEUE) private readonly queue: Queue,
  ) {}

  // Every target connection and media asset must belong to this client.
  // Returns the resolved connections and assets. Shared by createPost and updateDraft.
  private async resolveTargets(
    ctx: AuthContext,
    clientId: string,
    connectionIds: string[],
    mediaIds: string[],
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
    let assets: { mimeType: string }[] = [];
    if (mediaIds.length > 0) {
      assets = await this.prisma.mediaAsset.findMany({
        where: {
          id: { in: mediaIds },
          clientAccountId: clientId,
          workspaceId: ctx.workspaceId,
          deletedAt: null,
        },
      });
      if (assets.length !== mediaIds.length) {
        throw new BadRequestException({
          code: "INVALID_MEDIA",
          message: "One or more media do not belong to this client",
        });
      }
    }
    return { connections, assets };
  }

  // Refuse to publish when a network would leave some of the media out. Drafts are
  // exempt: they can be fixed later and are checked again when published.
  private assertMediaSupport(
    platforms: Array<{ key: string; name: string }>,
    media: { mimeType: string }[],
  ) {
    if (media.length === 0) return;
    const problems = platforms
      .map((p) =>
        describeMediaProblem(p.name, this.registry.get(p.key).maxImages, media),
      )
      .filter((problem): problem is string => problem !== null);
    if (problems.length > 0) {
      throw new BadRequestException({
        code: "MEDIA_NOT_SUPPORTED",
        message: [...new Set(problems)].join(". "),
      });
    }
  }

  // Enforce each platform's text limit against the effective text (caption ?? body).
  private assertTextLimits(
    connections: Array<{ id: string; platform: { name: string; capabilities: unknown } }>,
    text: string,
    captionByConnection: Map<string, string>,
  ) {
    for (const c of connections) {
      const effective = captionByConnection.get(c.id) ?? text;
      const caps = c.platform.capabilities as { maxTextLength?: number } | null;
      const limit = caps?.maxTextLength ?? DEFAULT_MAX_TEXT_LENGTH;
      if (effective.length > limit) {
        throw new BadRequestException({
          code: "TEXT_TOO_LONG",
          message: `Texto excede o limite de ${limit} caracteres para ${c.platform.name}`,
        });
      }
    }
  }

  async createPost(ctx: AuthContext, clientId: string, input: CreatePostInput) {
    const { connections, assets } = await this.resolveTargets(
      ctx,
      clientId,
      input.connectionIds,
      input.mediaIds,
    );

    // Decide the mode: draft (hold), scheduled (future), or publish now.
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

    // Per-connection caption overrides. An empty/blank caption falls back to body.
    const captionByConnection = new Map(
      (input.captions ?? [])
        .filter((c) => c.text.length > 0)
        .map((c) => [c.connectionId, c.text]),
    );
    this.assertTextLimits(connections, input.text, captionByConnection);
    if (!input.draft) {
      this.assertMediaSupport(connections.map((c) => c.platform), assets);
    }

    const post = await this.prisma.post.create({
      data: {
        workspaceId: ctx.workspaceId,
        clientAccountId: clientId,
        authorId: ctx.userId,
        type: input.mediaIds.length > 0 ? "IMAGE" : "TEXT",
        status,
        body: input.text,
        scheduledAt: isScheduled ? scheduledAt : null,
        targets: {
          create: connections.map((c) => ({
            connectionId: c.id,
            status: targetStatus,
            scheduledAt: isScheduled ? scheduledAt : null,
            caption: captionByConnection.get(c.id) ?? null,
          })),
        },
        media: {
          create: input.mediaIds.map((mediaId, order) => ({ mediaId, order })),
        },
      },
      include: { targets: true },
    });

    // Drafts are not enqueued. Scheduled jobs run after a delay.
    if (!input.draft) {
      const delay = isScheduled
        ? Math.max(0, scheduledAt!.getTime() - Date.now())
        : 0;
      for (const target of post.targets) {
        await this.enqueueTarget(target.id, delay);
      }
    }

    return this.getPost(ctx, clientId, post.id);
  }

  // Edit a DRAFT post: replace text, media and targets (with per-connection captions).
  // Only drafts are editable — queued/scheduled/published posts are immutable here.
  async updateDraft(
    ctx: AuthContext,
    clientId: string,
    postId: string,
    input: CreatePostInput,
  ) {
    const existing = await this.prisma.post.findFirst({
      where: { id: postId, clientAccountId: clientId, workspaceId: ctx.workspaceId },
    });
    if (!existing) {
      throw new NotFoundException({
        code: "POST_NOT_FOUND",
        message: "Post not found",
      });
    }
    if (existing.status !== PostStatus.DRAFT) {
      throw new BadRequestException({
        code: "NOT_A_DRAFT",
        message: "Apenas rascunhos podem ser editados",
      });
    }

    const { connections } = await this.resolveTargets(
      ctx,
      clientId,
      input.connectionIds,
      input.mediaIds,
    );

    const captionByConnection = new Map(
      (input.captions ?? [])
        .filter((c) => c.text.length > 0)
        .map((c) => [c.connectionId, c.text]),
    );
    this.assertTextLimits(connections, input.text, captionByConnection);

    await this.prisma.post.update({
      where: { id: postId },
      data: {
        type: input.mediaIds.length > 0 ? "IMAGE" : "TEXT",
        body: input.text,
        targets: {
          deleteMany: {},
          create: connections.map((c) => ({
            connectionId: c.id,
            status: PostTargetStatus.DRAFT,
            caption: captionByConnection.get(c.id) ?? null,
          })),
        },
        media: {
          deleteMany: {},
          create: input.mediaIds.map((mediaId, order) => ({ mediaId, order })),
        },
      },
    });
    return this.getPost(ctx, clientId, postId);
  }

  // Publish a draft or scheduled post immediately.
  async publishNow(ctx: AuthContext, clientId: string, postId: string) {
    const post = await this.prisma.post.findFirst({
      where: { id: postId, clientAccountId: clientId, workspaceId: ctx.workspaceId },
      include: {
        targets: { include: { connection: { include: { platform: true } } } },
        media: { include: { media: true } },
      },
    });
    if (!post) {
      throw new NotFoundException({
        code: "POST_NOT_FOUND",
        message: "Post not found",
      });
    }
    const targets = post.targets.filter(
      (t) =>
        t.status === PostTargetStatus.DRAFT ||
        t.status === PostTargetStatus.SCHEDULED,
    );
    if (targets.length === 0) {
      throw new BadRequestException({
        code: "NOTHING_TO_PUBLISH",
        message: "Nothing to publish in this post",
      });
    }
    this.assertMediaSupport(
      targets.map((t) => t.connection.platform),
      post.media.map((m) => m.media),
    );
    for (const t of targets) {
      await this.queue.remove(t.id).catch(() => undefined);
      await this.prisma.postTarget.update({
        where: { id: t.id },
        data: { status: PostTargetStatus.QUEUED, scheduledAt: null },
      });
      await this.enqueueTarget(t.id, 0);
    }
    await this.prisma.post.update({
      where: { id: postId },
      data: { status: PostStatus.QUEUED, scheduledAt: null },
    });
    return this.getPost(ctx, clientId, postId);
  }

  // Cancel a post that hasn't been published yet (draft / scheduled / queued).
  async cancelPost(ctx: AuthContext, clientId: string, postId: string) {
    const post = await this.prisma.post.findFirst({
      where: { id: postId, clientAccountId: clientId, workspaceId: ctx.workspaceId },
      include: { targets: true },
    });
    if (!post) {
      throw new NotFoundException({
        code: "POST_NOT_FOUND",
        message: "Post not found",
      });
    }
    const pre: PostTargetStatus[] = [
      PostTargetStatus.DRAFT,
      PostTargetStatus.SCHEDULED,
      PostTargetStatus.QUEUED,
    ];
    const cancellable = post.targets.filter((t) => pre.includes(t.status));
    if (cancellable.length === 0) {
      throw new BadRequestException({
        code: "NOTHING_TO_CANCEL",
        message: "Nothing to cancel in this post",
      });
    }
    for (const t of cancellable) {
      await this.queue.remove(t.id).catch(() => undefined);
      await this.prisma.postTarget.update({
        where: { id: t.id },
        data: { status: PostTargetStatus.CANCELLED },
      });
    }
    const after = await this.prisma.postTarget.findMany({ where: { postId } });
    if (after.every((t) => t.status === PostTargetStatus.CANCELLED)) {
      await this.prisma.post.update({
        where: { id: postId },
        data: { status: PostStatus.CANCELLED },
      });
    } else {
      await this.reconcilePost(postId);
    }
    return this.getPost(ctx, clientId, postId);
  }

  private async enqueueTarget(targetId: string, delay = 0): Promise<void> {
    await this.queue.add(
      "publish-target",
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

  // Called by the BullMQ worker (or directly in tests). Processes ONE target.
  async processTarget(targetId: string): Promise<void> {
    const target = await this.prisma.postTarget.findUnique({
      where: { id: targetId },
      include: {
        post: true,
        connection: { include: { platform: true } },
      },
    });
    if (!target) return;

    // Idempotency: never publish twice.
    if (
      target.externalId ||
      target.status === PostTargetStatus.PUBLISHED ||
      target.status === PostTargetStatus.CANCELLED
    ) {
      return;
    }

    await this.prisma.postTarget.update({
      where: { id: targetId },
      data: { status: PostTargetStatus.PROCESSING },
    });

    const conn = target.connection;
    if (conn.deletedAt || !conn.encryptedCredentials) {
      await this.failTarget(targetId, "Connection unavailable");
      await this.notifyFailure(target, conn.platform.key);
      await this.reconcilePost(target.postId);
      return;
    }

    let result;
    try {
      const adapter = this.registry.get(conn.platform.key);
      const credentials = this.crypto.decrypt(conn.encryptedCredentials);
      const text = target.caption ?? target.post.body ?? "";
      const media = await this.loadPostMedia(target.postId);
      // Last line of defence, e.g. for posts scheduled before this check existed.
      const problem = describeMediaProblem(conn.platform.name, adapter.maxImages, media);
      if (problem) throw new Error(problem);
      result = await adapter.publish(
        { externalId: conn.externalId, credentials },
        { text, media },
      );
    } catch (err) {
      this.logger.error(`Publish failed for target ${targetId}: ${String(err)}`);
      await this.failTarget(
        targetId,
        err instanceof Error ? err.message : "Erro ao publicar",
      );
      await this.notifyFailure(target, conn.platform.key);
      await this.reconcilePost(target.postId);
      return;
    }

    // Persist rotated credentials (e.g. a refreshed Bluesky session) so the next
    // publish/verify uses the fresh token instead of an invalidated one.
    if (result.credentials) {
      await this.prisma.socialConnection.update({
        where: { id: conn.id },
        data: { encryptedCredentials: this.crypto.encrypt(result.credentials) },
      });
    }

    if (result.status === "PUBLISHED") {
      await this.prisma.postTarget.update({
        where: { id: targetId },
        data: {
          status: PostTargetStatus.PUBLISHED,
          externalId: result.externalId ?? null,
          publishedAt: new Date(),
          error: null,
        },
      });
    } else if (result.status === "REQUIRES_MANUAL_ACTION") {
      await this.prisma.postTarget.update({
        where: { id: targetId },
        data: {
          status: PostTargetStatus.REQUIRES_MANUAL_ACTION,
          error: result.error ?? null,
        },
      });
    } else {
      await this.failTarget(targetId, result.error ?? "Falha ao publicar");
      await this.notifyFailure(target, conn.platform.key);
    }

    await this.reconcilePost(target.postId);
  }

  private async notifyFailure(
    target: { postId: string; post: { workspaceId: string; authorId: string | null } },
    platformKey: string,
  ): Promise<void> {
    await this.notifications.notify(
      target.post.workspaceId,
      target.post.authorId,
      "post.failed",
      { postId: target.postId, platform: platformKey },
    );
  }

  async getPost(ctx: AuthContext, clientId: string, postId: string) {
    const post = await this.prisma.post.findFirst({
      where: {
        id: postId,
        clientAccountId: clientId,
        workspaceId: ctx.workspaceId,
      },
      include: {
        targets: { include: { connection: { include: { platform: true } } } },
        media: { include: { media: true } },
      },
    });
    if (!post) {
      throw new NotFoundException({
        code: "POST_NOT_FOUND",
        message: "Post not found",
      });
    }
    return this.toDto(post);
  }

  async listPosts(ctx: AuthContext, clientId: string, filter?: string) {
    const statusFilter: Prisma.PostWhereInput =
      filter === "scheduled"
        ? { status: PostStatus.SCHEDULED }
        : filter === "draft"
          ? { status: PostStatus.DRAFT }
          : filter === "published"
            ? {
                status: {
                  in: [PostStatus.PUBLISHED, PostStatus.PARTIALLY_PUBLISHED],
                },
              }
            : filter === "failed"
              ? { status: PostStatus.FAILED }
              : {};

    const posts = await this.prisma.post.findMany({
      where: {
        clientAccountId: clientId,
        workspaceId: ctx.workspaceId,
        deletedAt: null,
        ...statusFilter,
      },
      include: {
        targets: { include: { connection: { include: { platform: true } } } },
        media: { include: { media: true } },
      },
      orderBy: { createdAt: "desc" },
      take: 50,
    });
    return posts.map((p) => this.toDto(p));
  }

  // ── Helpers ────────────────────────────────────────────────────────────────

  private async loadPostMedia(postId: string): Promise<PublishMedia[]> {
    const rows = await this.prisma.postMedia.findMany({
      where: { postId },
      include: { media: true },
      orderBy: { order: "asc" },
    });
    // Public base for platforms that fetch media by URL (Instagram).
    // The URL is signed + short-lived so no media is exposed without a signature.
    const publicBase = (process.env.PUBLIC_MEDIA_BASE_URL ?? "").replace(/\/+$/, "");
    const media: PublishMedia[] = [];
    for (const row of rows) {
      // Publishing without it would silently change the post.
      if (row.media.deletedAt) {
        throw new Error(`Attached media was deleted: ${row.media.fileName}`);
      }
      const bytes = await this.storage.read(row.media.storageKey);
      let url: string | undefined;
      if (publicBase) {
        const { exp, sig } = this.mediaSigning.sign(row.media.id);
        url = `${publicBase}/public/media/${row.media.id}?exp=${exp}&sig=${sig}`;
      }
      media.push({
        bytes,
        mimeType: row.media.mimeType,
        alt: row.media.fileName,
        url,
      });
    }
    return media;
  }

  private async failTarget(targetId: string, message: string): Promise<void> {
    await this.prisma.postTarget.update({
      where: { id: targetId },
      data: { status: PostTargetStatus.FAILED, error: message },
    });
  }

  private async reconcilePost(postId: string): Promise<void> {
    const targets = await this.prisma.postTarget.findMany({ where: { postId } });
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

    await this.prisma.post.update({
      where: { id: postId },
      data: {
        status,
        ...(status === PostStatus.PUBLISHED ? { publishedAt: new Date() } : {}),
      },
    });
  }

  private toDto(post: PostWithTargets) {
    return {
      id: post.id,
      text: post.body,
      status: post.status,
      scheduledAt: post.scheduledAt,
      createdAt: post.createdAt,
      media: post.media
        .sort((a, b) => a.order - b.order)
        .map((pm) => ({
          id: pm.media.id,
          type: pm.media.type,
          url: `/api/clients/${post.clientAccountId}/media/${pm.media.id}/raw`,
        })),
      targets: post.targets.map((t) => ({
        id: t.id,
        status: t.status,
        connectionId: t.connectionId,
        platformKey: t.connection.platform.key,
        platformName: t.connection.platform.name,
        handle: t.connection.handle,
        externalId: t.externalId,
        caption: t.caption,
        error: t.error,
      })),
    };
  }
}
