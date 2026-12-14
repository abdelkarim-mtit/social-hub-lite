import {
  Injectable,
  Logger,
  type OnModuleDestroy,
  type OnModuleInit,
} from "@nestjs/common";
import { ConnectionStatus } from "@shl/database";
import { PrismaService } from "../prisma/prisma.service";
import { AdapterRegistry } from "../integrations/adapter.registry";
import { MessagingService } from "./messaging.service";

// Background worker: periodically pulls messages from every messaging-capable
// connection. Interval comes from MESSAGING_SYNC_INTERVAL_MS (0 = disabled).
@Injectable()
export class MessagingSyncService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger("MessagingSync");
  private timer?: ReturnType<typeof setInterval>;
  private running = false;

  constructor(
    private readonly prisma: PrismaService,
    private readonly registry: AdapterRegistry,
    private readonly messaging: MessagingService,
  ) {}

  onModuleInit(): void {
    const ms = Number(process.env.MESSAGING_SYNC_INTERVAL_MS ?? 0);
    if (ms > 0) {
      this.timer = setInterval(() => void this.runOnce(), ms);
      this.logger.log(`Auto-sync enabled every ${ms}ms`);
    }
  }

  onModuleDestroy(): void {
    if (this.timer) clearInterval(this.timer);
  }

  private async runOnce(): Promise<void> {
    if (this.running) return; // avoid overlap on slow syncs
    this.running = true;
    try {
      const connections = await this.prisma.socialConnection.findMany({
        where: { deletedAt: null, status: ConnectionStatus.CONNECTED },
        select: {
          workspaceId: true,
          clientAccountId: true,
          platform: { select: { key: true } },
        },
      });

      const done = new Set<string>();
      for (const c of connections) {
        const adapter = this.registry.has(c.platform.key)
          ? this.registry.get(c.platform.key)
          : null;
        if (!adapter?.fetchConversations) continue;
        if (done.has(c.clientAccountId)) continue;
        done.add(c.clientAccountId);
        await this.messaging
          .syncClient(c.workspaceId, c.clientAccountId)
          .catch((err) => this.logger.warn(`auto-sync: ${String(err)}`));
      }
    } catch (err) {
      this.logger.warn(`auto-sync run failed: ${String(err)}`);
    } finally {
      this.running = false;
    }
  }
}
