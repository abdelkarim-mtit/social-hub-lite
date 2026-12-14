import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Post,
  Query,
  Res,
  UseGuards,
} from "@nestjs/common";
import type { Response } from "express";
import { WorkspaceRole } from "@shl/database";
import {
  connectConnectionSchema,
  type ConnectConnectionInput,
} from "@shl/validation";
import { AuthCtx } from "../common/decorators/auth-ctx.decorator";
import { Public } from "../common/decorators/public.decorator";
import { Roles } from "../common/decorators/roles.decorator";
import { ClientAccessGuard } from "../common/guards/client-access.guard";
import { ZodValidationPipe } from "../common/pipes/zod-validation.pipe";
import type { AuthContext } from "../auth/auth.types";
import { ConnectionsService } from "./connections.service";

function webUrl(): string {
  return (
    (process.env.CORS_ORIGINS ?? "http://localhost:5173").split(",")[0]?.trim() ??
    "http://localhost:5173"
  );
}

// Public OAuth callback: the provider redirects the browser here with code+state.
@Controller("connections/oauth")
export class OAuthCallbackController {
  constructor(private readonly connections: ConnectionsService) {}

  @Public()
  @Get("callback")
  async callback(
    @Query("code") code: string,
    @Query("state") state: string,
    @Res() res: Response,
  ): Promise<void> {
    try {
      if (!code || !state) throw new Error("missing params");
      await this.connections.oauthCallback(code, state);
      res.redirect(`${webUrl()}/conexoes?oauth=success`);
    } catch {
      res.redirect(`${webUrl()}/conexoes?oauth=error`);
    }
  }
}

// Platform catalog — any authenticated user can read it.
@Controller("platforms")
export class PlatformsController {
  constructor(private readonly connections: ConnectionsService) {}

  @Get()
  list() {
    return this.connections.listPlatforms();
  }
}

// Connections live under a client and are protected by ClientAccessGuard.
@Controller("clients/:clientId/connections")
@UseGuards(ClientAccessGuard)
export class ConnectionsController {
  constructor(private readonly connections: ConnectionsService) {}

  @Get()
  list(@AuthCtx() ctx: AuthContext, @Param("clientId") clientId: string) {
    return this.connections.listForClient(ctx, clientId);
  }

  // Returns the provider authorization URL; the frontend redirects the browser.
  @Get("oauth/:platformKey/start")
  @Roles(WorkspaceRole.OWNER, WorkspaceRole.ADMIN)
  oauthStart(
    @AuthCtx() ctx: AuthContext,
    @Param("clientId") clientId: string,
    @Param("platformKey") platformKey: string,
  ) {
    return this.connections.oauthStart(ctx, clientId, platformKey);
  }

  @Post()
  @Roles(WorkspaceRole.OWNER, WorkspaceRole.ADMIN)
  @HttpCode(201)
  connect(
    @AuthCtx() ctx: AuthContext,
    @Param("clientId") clientId: string,
    @Body(new ZodValidationPipe(connectConnectionSchema))
    dto: ConnectConnectionInput,
  ) {
    return this.connections.connect(ctx, clientId, dto);
  }

  @Post(":connectionId/verify")
  @Roles(WorkspaceRole.OWNER, WorkspaceRole.ADMIN)
  @HttpCode(200)
  verify(
    @AuthCtx() ctx: AuthContext,
    @Param("clientId") clientId: string,
    @Param("connectionId") connectionId: string,
  ) {
    return this.connections.verify(ctx, clientId, connectionId);
  }

  @Delete(":connectionId")
  @Roles(WorkspaceRole.OWNER, WorkspaceRole.ADMIN)
  @HttpCode(200)
  disconnect(
    @AuthCtx() ctx: AuthContext,
    @Param("clientId") clientId: string,
    @Param("connectionId") connectionId: string,
  ) {
    return this.connections.disconnect(ctx, clientId, connectionId);
  }
}
