import {
  type CanActivate,
  type ExecutionContext,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import { WorkspaceRole } from "@shl/database";
import { IS_PUBLIC_KEY } from "../decorators/public.decorator";
import { PrismaService } from "../../prisma/prisma.service";
import type { AuthContext, AuthenticatedUser } from "../../auth/auth.types";

// Resolves the authenticated user's workspace role and client-access list, then
// attaches it as req.authContext. Runs after JwtAuthGuard on non-public routes.
@Injectable()
export class WorkspaceContextGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly prisma: PrismaService,
  ) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      ctx.getHandler(),
      ctx.getClass(),
    ]);
    if (isPublic) return true;

    const req = ctx.switchToHttp().getRequest<{
      user?: AuthenticatedUser;
      authContext?: AuthContext;
    }>();
    const user = req.user;
    if (!user) {
      throw new UnauthorizedException({
        code: "UNAUTHORIZED",
        message: "Not authenticated",
      });
    }

    const membership = await this.prisma.workspaceMember.findFirst({
      where: { userId: user.userId, workspace: { slug: "default" } },
    });
    if (!membership) {
      throw new ForbiddenException({
        code: "NO_WORKSPACE_ACCESS",
        message: "User has no access to the workspace",
      });
    }

    const clientMembers = await this.prisma.clientMember.findMany({
      where: { userId: user.userId, workspaceId: membership.workspaceId },
      select: { clientAccountId: true },
    });

    const isAdmin =
      membership.role === WorkspaceRole.OWNER ||
      membership.role === WorkspaceRole.ADMIN;

    req.authContext = {
      userId: user.userId,
      email: user.email,
      workspaceId: membership.workspaceId,
      role: membership.role,
      clientAccountIds: clientMembers.map((c) => c.clientAccountId),
      isAdmin,
    };
    return true;
  }
}
