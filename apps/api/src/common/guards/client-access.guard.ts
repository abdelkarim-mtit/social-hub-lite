import {
  type CanActivate,
  type ExecutionContext,
  ForbiddenException,
  Injectable,
} from "@nestjs/common";
import type { AuthContext } from "../../auth/auth.types";

// Guards routes that carry a :clientId param. Admins (OWNER/ADMIN) reach any
// client; everyone else only the clients they are members of. This is the
// backend enforcement of multi-tenant isolation — never rely on the frontend.
@Injectable()
export class ClientAccessGuard implements CanActivate {
  canActivate(ctx: ExecutionContext): boolean {
    const req = ctx.switchToHttp().getRequest<{
      authContext?: AuthContext;
      params: Record<string, string>;
    }>();
    const authCtx = req.authContext;
    if (!authCtx) {
      throw new ForbiddenException({
        code: "FORBIDDEN",
        message: "Missing authorization context",
      });
    }

    const clientId = req.params.clientId;
    if (authCtx.isAdmin) return true;
    if (!clientId || !authCtx.clientAccountIds.includes(clientId)) {
      // 403, not 404 — the resource may exist, the user just can't reach it.
      throw new ForbiddenException({
        code: "NO_CLIENT_ACCESS",
        message: "Sem acesso a este cliente",
      });
    }
    return true;
  }
}
