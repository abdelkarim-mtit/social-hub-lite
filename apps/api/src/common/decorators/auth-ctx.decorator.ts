import { createParamDecorator, type ExecutionContext } from "@nestjs/common";
import type { AuthContext } from "../../auth/auth.types";

// Injects the per-request AuthContext resolved by WorkspaceContextGuard.
export const AuthCtx = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): AuthContext => {
    const req = ctx.switchToHttp().getRequest<{ authContext: AuthContext }>();
    return req.authContext;
  },
);
