import {
  Injectable,
  Logger,
  type OnModuleDestroy,
  type OnModuleInit,
} from "@nestjs/common";
import { ConnectionStatus, WorkspaceRole, type Prisma } from "@shl/database";
import { PrismaService } from "../prisma/prisma.service";
import { AdapterRegistry } from "../integrations/adapter.registry";
import { CryptoService } from "../integrations/crypto.service";
import { NotificationsService } from "../notifications/notifications.service";

// Background worker: periodically re-verifies connected accounts and flags the
// ones whose session/token expired, notifying the team. Interval comes from
// CONNECTION_VERIFY_INTERVAL_MS (0 = disabled).
@Injectable()
export class ConnectionHealthService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger("ConnectionHealth");
  private timer?: ReturnType<typeof setInterval>;
  private running = false;

  constructor(
    private readonly prisma: PrismaService,
    private readonly registry: AdapterRegistry,
    private readonly crypto: CryptoService,
    private readonly notifications: NotificationsService,
  ) {}

  onModuleInit(): void {
    const ms = Number(process.env.CONNECTION_VERIFY_INTERVAL_MS ?? 0);
    if (ms > 0) {
      this.timer = setInterval(() => void this.runOnce(), ms);
      this.logger.log(`Connection health checks every ${ms}ms`);
    }
  }

  onModuleDestroy(): void {
    if (this.timer) clearInterval(this.timer);
  }

  async runOnce(): Promise<void> {
    if (this.running) return;
    this.running = true;
    try {
      const connections = await this.prisma.socialConnection.findMany({
        where: { deletedAt: null, status: ConnectionStatus.CONNECTED },
        include: { platform: true },
      });
      for (const conn of connections) {
        await this.checkConnection(conn);
      }
    } catch (err) {
      this.logger.warn(`health check failed: ${String(err)}`);
    } finally {
      this.running = false;
    }
  }

  // Verify one connection; on failure flag it and notify. Returns the result.
  async checkConnection(
    conn: Prisma.SocialConnectionGetPayload<{ include: { platform: true } }>,
  ): Promise<boolean> {
    if (!this.registry.has(conn.platform.key) || !conn.encryptedCredentials) {
      return true; // nothing to check
    }
    let ok = false;
    // Credentials refreshed during the check (e.g. a rotated Bluesky session).
    let refreshedCredentials: string | null = null;
    try {
      const adapter = this.registry.get(conn.platform.key);
      const ref = {
        externalId: conn.externalId,
        credentials: this.crypto.decrypt(conn.encryptedCredentials),
      };
      if (adapter.reverify) {
        const result = await adapter.reverify(ref);
        ok = result.ok;
        refreshedCredentials = result.credentials;
      } else {
        ok = await adapter.verify(ref);
      }
    } catch {
      ok = false;
    }

    if (ok) {
      await this.prisma.socialConnection.update({
        where: { id: conn.id },
        data: {
          lastVerifiedAt: new Date(),
          // Persist the rotated session so the next check doesn't fail.
          ...(refreshedCredentials
            ? { encryptedCredentials: this.crypto.encrypt(refreshedCredentials) }
            : {}),
        },
      });
    } else {
      await this.prisma.socialConnection.update({
        where: { id: conn.id },
        data: { status: ConnectionStatus.NEEDS_REAUTH },
      });
      await this.notifyReauth(
        conn.workspaceId,
        conn.clientAccountId,
        conn.platform.key,
        conn.id,
      );
    }
    return ok;
  }

  private async notifyReauth(
    workspaceId: string,
    clientId: string,
    platformKey: string,
    connectionId: string,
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
      await this.notifications.notify(workspaceId, userId, "connection.reauth", {
        clientId,
        platform: platformKey,
        connectionId,
      });
    }
  }
}
