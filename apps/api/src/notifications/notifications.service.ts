import { Injectable } from "@nestjs/common";
import type { Prisma } from "@shl/database";
import { PrismaService } from "../prisma/prisma.service";
import type { AuthContext } from "../auth/auth.types";

@Injectable()
export class NotificationsService {
  constructor(private readonly prisma: PrismaService) {}

  async list(ctx: AuthContext) {
    const [items, unread] = await Promise.all([
      this.prisma.notification.findMany({
        where: { userId: ctx.userId, workspaceId: ctx.workspaceId },
        orderBy: { createdAt: "desc" },
        take: 30,
      }),
      this.prisma.notification.count({
        where: { userId: ctx.userId, readAt: null },
      }),
    ]);
    return {
      unread,
      items: items.map((n) => ({
        id: n.id,
        type: n.type,
        payload: n.payload,
        readAt: n.readAt,
        createdAt: n.createdAt,
      })),
    };
  }

  async markRead(ctx: AuthContext, id: string): Promise<{ success: true }> {
    await this.prisma.notification.updateMany({
      where: { id, userId: ctx.userId },
      data: { readAt: new Date() },
    });
    return { success: true };
  }

  async markAllRead(ctx: AuthContext): Promise<{ success: true }> {
    await this.prisma.notification.updateMany({
      where: { userId: ctx.userId, readAt: null },
      data: { readAt: new Date() },
    });
    return { success: true };
  }

  // Used by other services to raise a notification for a user.
  async notify(
    workspaceId: string,
    userId: string | null | undefined,
    type: string,
    payload?: Prisma.InputJsonValue,
  ): Promise<void> {
    if (!userId) return;
    await this.prisma.notification.create({
      data: { workspaceId, userId, type, payload },
    });
  }
}
