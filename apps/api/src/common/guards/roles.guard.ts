import {
  type CanActivate,
  type ExecutionContext,
  ForbiddenException,
  Injectable,
} from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import type { WorkspaceRole } from "@shl/database";
import { ROLES_KEY } from "../decorators/roles.decorator";
import { IS_PUBLIC_KEY } from "../decorators/public.decorator";
import type { AuthContext } from "../../auth/auth.types";

// Enforces @Roles(...) against the resolved AuthContext. Routes with no @Roles
// metadata are allowed (authentication alone suffices).
@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(ctx: ExecutionContext): boolean {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      ctx.getHandler(),
      ctx.getClass(),
    ]);
    if (isPublic) return true;

    const roles = this.reflector.getAllAndOverride<WorkspaceRole[]>(ROLES_KEY, [
      ctx.getHandler(),
      ctx.getClass(),
    ]);
    if (!roles || roles.length === 0) return true;

    const req = ctx.switchToHttp().getRequest<{ authContext?: AuthContext }>();
    const role = req.authContext?.role;
    if (!role || !roles.includes(role)) {
      throw new ForbiddenException({
        code: "INSUFFICIENT_ROLE",
        message: "Insufficient permission for this action",
      });
    }
    return true;
  }
}
