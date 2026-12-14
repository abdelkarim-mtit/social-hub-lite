import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
} from "@nestjs/common";
import {
  ConnectionStatus,
  ConversationStatus,
  MessageDirection,
  MessageStatus,
  WorkspaceRole,
  type Prisma,
} from "@shl/database";
import { PrismaService } from "../prisma/prisma.service";
import { AdapterRegistry } from "../integrations/adapter.registry";
import { CryptoService } from "../integrations/crypto.service";
import { NotificationsService } from "../notifications/notifications.service";
import { MessagingGateway } from "./messaging.gateway";
import type { AuthContext } from "../auth/auth.types";

type ConversationWithConn = Prisma.ConversationGetPayload<{
  include: { connection: { include: { platform: true } } };
}>;

@Injectable()
export class MessagingService {
  private readonly logger = new Logger("MessagingService");

  constructor(
    private readonly prisma: PrismaService,
    private readonly registry: AdapterRegistry,
    private readonly crypto: CryptoService,
    private readonly gateway: MessagingGateway,
    private readonly notifications: NotificationsService,
  ) {}

  async listConversations(
    ctx: AuthContext,
    clientId: string,
    status?: string,
  ) {
    const convos = await this.prisma.conversation.findMany({
      where: {
        clientAccountId: clientId,
        workspaceId: ctx.workspaceId,
        ...(status === "OPEN" || status === "PENDING" || status === "RESOLVED"
          ? { status: status as ConversationStatus }
          : {}),
      },
      include: { connection: { include: { platform: true } } },
      orderBy: [{ lastMessageAt: "desc" }, { createdAt: "desc" }],
    });
    return convos.map((c) => this.toConvDto(c));
  }

  async setConversationStatus(
    ctx: AuthContext,
    clientId: string,
    conversationId: string,
    status: ConversationStatus,
  ) {
    await this.findConvScoped(ctx, clientId, conversationId);
    const updated = await this.prisma.conversation.update({
      where: { id: conversationId },
      data: { status },
      include: { connection: { include: { platform: true } } },
    });
    return this.toConvDto(updated);
  }

  // ── Quick replies (canned responses, shared by the team) ───────────────────

  async listQuickReplies(ctx: AuthContext, clientId: string) {
    const rows = await this.prisma.quickReply.findMany({
      where: {
        workspaceId: ctx.workspaceId,
        OR: [{ clientAccountId: clientId }, { clientAccountId: null }],
      },
      orderBy: { title: "asc" },
    });
    return rows.map((r) => ({ id: r.id, title: r.title, body: r.body }));
  }

  async createQuickReply(
    ctx: AuthContext,
    clientId: string,
    input: { title: string; body: string },
  ) {
    const r = await this.prisma.quickReply.create({
      data: {
        workspaceId: ctx.workspaceId,
        clientAccountId: clientId,
        title: input.title,
        body: input.body,
      },
    });
    return { id: r.id, title: r.title, body: r.body };
  }

  async deleteQuickReply(
    ctx: AuthContext,
    _clientId: string,
    id: string,
  ): Promise<{ success: true }> {
    await this.prisma.quickReply.deleteMany({
      where: { id, workspaceId: ctx.workspaceId },
    });
    return { success: true };
  }

  async listMessages(
    ctx: AuthContext,
    clientId: string,
    conversationId: string,
  ) {
    const conv = await this.findConvScoped(ctx, clientId, conversationId);
    const messages = await this.prisma.message.findMany({
      where: { conversationId: conv.id },
      orderBy: { sentAt: "asc" },
    });
    // Opening a conversation marks it read.
    if (conv.unreadCount > 0) {
      await this.prisma.conversation.update({
        where: { id: conv.id },
        data: { unreadCount: 0 },
      });
    }
    return messages.map((m) => ({
      id: m.id,
      direction: m.direction,
      body: m.body,
      sentAt: m.sentAt,
      status: m.status,
    }));
  }

  // Manual sync (from an authenticated request).
  async sync(ctx: AuthContext, clientId: string) {
    return this.syncClient(ctx.workspaceId, clientId);
  }

  // Pull conversations/messages from every messaging-capable connection of a
  // client. Also used by the background auto-sync worker (no AuthContext).
  async syncClient(workspaceId: string, clientId: string) {
    const connections = await this.prisma.socialConnection.findMany({
      where: {
        clientAccountId: clientId,
        workspaceId,
        deletedAt: null,
        status: ConnectionStatus.CONNECTED,
      },
      include: { platform: true },
    });

    let importedConversations = 0;
    let newMessages = 0;
    let newInbound = 0;
    const errors: string[] = [];

    for (const conn of connections) {
      const adapter = this.registry.has(conn.platform.key)
        ? this.registry.get(conn.platform.key)
        : null;
      if (!adapter?.fetchConversations || !conn.encryptedCredentials) continue;

      let fetched;
      try {
        fetched = await adapter.fetchConversations({
          externalId: conn.externalId,
          credentials: this.crypto.decrypt(conn.encryptedCredentials),
        });
      } catch (err) {
        const msg = err instanceof Error ? err.message : "erro";
        this.logger.warn(`Sync failed for ${conn.platform.key}: ${msg}`);
        errors.push(`${conn.platform.name}: ${msg}`);
        continue;
      }

      // Persist a rotated session (self-heal) so the next sync uses fresh creds.
      if (fetched.credentials) {
        await this.prisma.socialConnection.update({
          where: { id: conn.id },
          data: { encryptedCredentials: this.crypto.encrypt(fetched.credentials) },
        });
      }

      for (const c of fetched.conversations) {
        const conversation = await this.prisma.conversation.upsert({
          where: {
            connectionId_externalId: {
              connectionId: conn.id,
              externalId: c.externalId,
            },
          },
          update: {
            contactName: c.contactName,
            contactHandle: c.contactHandle,
            contactAvatarUrl: c.contactAvatarUrl,
            lastMessageAt: c.lastMessageAt,
          },
          create: {
            workspaceId,
            clientAccountId: clientId,
            connectionId: conn.id,
            externalId: c.externalId,
            contactName: c.contactName,
            contactHandle: c.contactHandle,
            contactAvatarUrl: c.contactAvatarUrl,
            lastMessageAt: c.lastMessageAt,
          },
        });

        for (const m of c.messages) {
          // Dedupe by (connectionId, externalMessageId): create new ones only.
          try {
            await this.prisma.message.create({
              data: {
                workspaceId,
                conversationId: conversation.id,
                connectionId: conn.id,
                externalMessageId: m.externalMessageId,
                direction: m.direction as MessageDirection,
                body: m.body,
                sentAt: m.sentAt,
                status:
                  m.direction === "INBOUND"
                    ? MessageStatus.RECEIVED
                    : MessageStatus.SENT,
              },
            });
            newMessages++;
            if (m.direction === "INBOUND") {
              newInbound++;
              await this.prisma.conversation.update({
                where: { id: conversation.id },
                data: { unreadCount: { increment: 1 } },
              });
            }
          } catch {
            // Already imported — skip.
          }
        }
        importedConversations++;
      }
    }

    // Notify connected clients in real time when something new arrived.
    if (newMessages > 0) this.gateway.emitClientUpdate(clientId);
    if (newInbound > 0) await this.notifyNewInbound(workspaceId, clientId, newInbound);

    return { success: true, conversations: importedConversations, errors };
  }

  // Notify the client's members and workspace admins about new inbound messages.
  private async notifyNewInbound(
    workspaceId: string,
    clientId: string,
    count: number,
  ): Promise<void> {
    const [admins, members] = await Promise.all([
      this.prisma.workspaceMember.findMany({
        where: {
          workspaceId,
          role: { in: [WorkspaceRole.OWNER, WorkspaceRole.ADMIN] },
        },
        select: { userId: true },
      }),
      this.prisma.clientMember.findMany({
        where: { workspaceId, clientAccountId: clientId },
        select: { userId: true },
      }),
    ]);
    const userIds = new Set([
      ...admins.map((a) => a.userId),
      ...members.map((m) => m.userId),
    ]);
    for (const userId of userIds) {
      await this.notifications.notify(workspaceId, userId, "message.new", {
        clientId,
        count,
      });
    }
  }

  async reply(
    ctx: AuthContext,
    clientId: string,
    conversationId: string,
    text: string,
  ) {
    const conv = await this.findConvScoped(ctx, clientId, conversationId);
    const adapter = this.registry.has(conv.connection.platform.key)
      ? this.registry.get(conv.connection.platform.key)
      : null;
    if (!adapter?.sendMessage || !conv.connection.encryptedCredentials) {
      throw new BadRequestException({
        code: "MESSAGING_UNSUPPORTED",
        message: "This connection does not support sending messages",
      });
    }

    let result;
    try {
      result = await adapter.sendMessage(
        {
          externalId: conv.connection.externalId,
          credentials: this.crypto.decrypt(conv.connection.encryptedCredentials),
        },
        { conversationExternalId: conv.externalId, text },
      );
    } catch (err) {
      throw new BadRequestException({
        code: "SEND_FAILED",
        message:
          err instanceof Error
            ? `Não foi possível enviar: ${err.message}`
            : "Could not send",
      });
    }

    // Persist a rotated session (self-heal) if the adapter refreshed it.
    if (result.credentials) {
      await this.prisma.socialConnection.update({
        where: { id: conv.connectionId },
        data: { encryptedCredentials: this.crypto.encrypt(result.credentials) },
      });
    }

    const message = await this.prisma.message.create({
      data: {
        workspaceId: ctx.workspaceId,
        conversationId: conv.id,
        connectionId: conv.connectionId,
        externalMessageId: result.externalMessageId,
        direction: MessageDirection.OUTBOUND,
        body: text,
        sentAt: result.sentAt,
        status: MessageStatus.SENT,
      },
    });
    await this.prisma.conversation.update({
      where: { id: conv.id },
      data: { lastMessageAt: result.sentAt },
    });
    this.gateway.emitClientUpdate(clientId);

    return {
      id: message.id,
      direction: message.direction,
      body: message.body,
      sentAt: message.sentAt,
      status: message.status,
    };
  }

  private async findConvScoped(
    ctx: AuthContext,
    clientId: string,
    conversationId: string,
  ): Promise<ConversationWithConn> {
    const conv = await this.prisma.conversation.findFirst({
      where: {
        id: conversationId,
        clientAccountId: clientId,
        workspaceId: ctx.workspaceId,
      },
      include: { connection: { include: { platform: true } } },
    });
    if (!conv) {
      throw new NotFoundException({
        code: "CONVERSATION_NOT_FOUND",
        message: "Conversation not found",
      });
    }
    return conv;
  }

  private toConvDto(c: ConversationWithConn) {
    return {
      id: c.id,
      externalId: c.externalId,
      contactName: c.contactName,
      contactHandle: c.contactHandle,
      contactAvatarUrl: c.contactAvatarUrl,
      status: c.status,
      unreadCount: c.unreadCount,
      lastMessageAt: c.lastMessageAt,
      platformKey: c.connection.platform.key,
      platformName: c.connection.platform.name,
    };
  }
}
