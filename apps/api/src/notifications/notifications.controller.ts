import { Controller, Get, HttpCode, Param, Post } from "@nestjs/common";
import { AuthCtx } from "../common/decorators/auth-ctx.decorator";
import type { AuthContext } from "../auth/auth.types";
import { NotificationsService } from "./notifications.service";

@Controller("notifications")
export class NotificationsController {
  constructor(private readonly notifications: NotificationsService) {}

  @Get()
  list(@AuthCtx() ctx: AuthContext) {
    return this.notifications.list(ctx);
  }

  @Post(":id/read")
  @HttpCode(200)
  read(@AuthCtx() ctx: AuthContext, @Param("id") id: string) {
    return this.notifications.markRead(ctx, id);
  }

  @Post("read-all")
  @HttpCode(200)
  readAll(@AuthCtx() ctx: AuthContext) {
    return this.notifications.markAllRead(ctx);
  }
}
