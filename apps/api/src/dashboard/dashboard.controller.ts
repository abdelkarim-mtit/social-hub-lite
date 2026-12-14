import { Controller, Get } from "@nestjs/common";
import { AuthCtx } from "../common/decorators/auth-ctx.decorator";
import type { AuthContext } from "../auth/auth.types";
import { DashboardService } from "./dashboard.service";

@Controller("dashboard")
export class DashboardController {
  constructor(private readonly dashboard: DashboardService) {}

  @Get()
  summary(@AuthCtx() ctx: AuthContext) {
    return this.dashboard.summary(ctx);
  }
}
