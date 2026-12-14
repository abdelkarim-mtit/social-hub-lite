import { resolve } from "node:path";
import { Module } from "@nestjs/common";
import { ConfigModule } from "@nestjs/config";
import { APP_GUARD } from "@nestjs/core";
import { BullModule } from "@nestjs/bullmq";
import { ThrottlerGuard, ThrottlerModule } from "@nestjs/throttler";
import { PrismaModule } from "./prisma/prisma.module";
import { IntegrationsModule } from "./integrations/integrations.module";
import { StorageModule } from "./storage/storage.module";
import { NotificationsModule } from "./notifications/notifications.module";
import { HealthModule } from "./health/health.module";
import { AuthModule } from "./auth/auth.module";
import { WorkspaceModule } from "./workspace/workspace.module";
import { ClientsModule } from "./clients/clients.module";
import { DashboardModule } from "./dashboard/dashboard.module";
import { ConnectionsModule } from "./connections/connections.module";
import { PublishingModule } from "./publishing/publishing.module";
import { ArticlesModule } from "./articles/articles.module";
import { MediaModule } from "./media/media.module";
import { MessagingModule } from "./messaging/messaging.module";
import { JwtAuthGuard } from "./auth/jwt-auth.guard";
import { WorkspaceContextGuard } from "./common/guards/workspace-context.guard";
import { RolesGuard } from "./common/guards/roles.guard";

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: [resolve(__dirname, "../../../.env")],
    }),
    BullModule.forRoot({
      connection: {
        host: process.env.REDIS_HOST ?? "localhost",
        port: Number(process.env.REDIS_PORT ?? 6379),
      },
    }),
    // Global rate limit (per IP); tightened on auth routes via @Throttle.
    // Disabled under tests so the suite's repeated logins aren't throttled.
    ThrottlerModule.forRoot({
      throttlers: [{ ttl: 60000, limit: 120 }],
      skipIf: () => process.env.NODE_ENV === "test",
    }),
    PrismaModule,
    IntegrationsModule,
    StorageModule,
    NotificationsModule,
    HealthModule,
    AuthModule,
    WorkspaceModule,
    ClientsModule,
    DashboardModule,
    ConnectionsModule,
    PublishingModule,
    ArticlesModule,
    MediaModule,
    MessagingModule,
  ],
  providers: [
    // Global guard chain, executed in this order on every non-@Public() route:
    //   0. rate limit (per IP)
    //   1. authenticate (JWT) → req.user
    //   2. resolve workspace role + client access → req.authContext
    //   3. enforce @Roles(...)
    { provide: APP_GUARD, useClass: ThrottlerGuard },
    { provide: APP_GUARD, useClass: JwtAuthGuard },
    { provide: APP_GUARD, useClass: WorkspaceContextGuard },
    { provide: APP_GUARD, useClass: RolesGuard },
  ],
})
export class AppModule {}
