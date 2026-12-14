import { Module } from "@nestjs/common";
import {
  ConnectionsController,
  OAuthCallbackController,
  PlatformsController,
} from "./connections.controller";
import { ConnectionsService } from "./connections.service";
import { ConnectionHealthService } from "./connection-health.service";
import { OAuthStateService } from "./oauth-state.service";

@Module({
  controllers: [
    PlatformsController,
    ConnectionsController,
    OAuthCallbackController,
  ],
  providers: [ConnectionsService, ConnectionHealthService, OAuthStateService],
  exports: [ConnectionsService],
})
export class ConnectionsModule {}
