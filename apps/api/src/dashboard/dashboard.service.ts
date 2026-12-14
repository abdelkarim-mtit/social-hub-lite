import { Injectable } from "@nestjs/common";
import {
  ConnectionStatus,
  PostStatus,
  type Prisma,
} from "@shl/database";
import { PrismaService } from "../prisma/prisma.service";
import type { AuthContext } from "../auth/auth.types";

@Injectable()
export class DashboardService {
  constructor(private readonly prisma: PrismaService) {}

  // Workspace summary, scoped to the clients this user may access.
  async summary(ctx: AuthContext) {
    const clientWhere: Prisma.ClientAccountWhereInput = {
      workspaceId: ctx.workspaceId,
      deletedAt: null,
      ...(ctx.isAdmin ? {} : { id: { in: ctx.clientAccountIds } }),
    };
    const clients = await this.prisma.clientAccount.findMany({
      where: clientWhere,
      select: { id: true },
    });
    const clientIds = clients.map((c) => c.id);
    const scope = {
      workspaceId: ctx.workspaceId,
      clientAccountId: { in: clientIds },
    };

    const [
      connections,
      scheduledPosts,
      failedPosts,
      pending,
      scheduledArticles,
      publishedArticles,
    ] = await Promise.all([
      this.prisma.socialConnection.count({
        where: { ...scope, deletedAt: null, status: ConnectionStatus.CONNECTED },
      }),
      this.prisma.post.count({
        where: { ...scope, deletedAt: null, status: PostStatus.SCHEDULED },
      }),
      this.prisma.post.count({
        where: { ...scope, deletedAt: null, status: PostStatus.FAILED },
      }),
      this.prisma.conversation.aggregate({
        where: scope,
        _sum: { unreadCount: true },
      }),
      this.prisma.article.count({
        where: { ...scope, deletedAt: null, status: PostStatus.SCHEDULED },
      }),
      this.prisma.article.count({
        where: {
          ...scope,
          deletedAt: null,
          status: { in: [PostStatus.PUBLISHED, PostStatus.PARTIALLY_PUBLISHED] },
        },
      }),
    ]);

    return {
      clients: clientIds.length,
      connections,
      scheduledPosts,
      failedPosts,
      pendingMessages: pending._sum.unreadCount ?? 0,
      scheduledArticles,
      publishedArticles,
    };
  }
}
