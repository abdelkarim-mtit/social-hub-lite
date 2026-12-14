import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  Patch,
  Post,
} from "@nestjs/common";
import { WorkspaceRole } from "@shl/database";
import {
  acceptInvitationSchema,
  changeRoleSchema,
  inviteMemberSchema,
  type AcceptInvitationInput,
  type ChangeRoleInput,
  type InviteMemberInput,
} from "@shl/validation";
import { AuthCtx } from "../common/decorators/auth-ctx.decorator";
import { Public } from "../common/decorators/public.decorator";
import { Roles } from "../common/decorators/roles.decorator";
import { ZodValidationPipe } from "../common/pipes/zod-validation.pipe";
import type { AuthContext } from "../auth/auth.types";
import { WorkspaceService } from "./workspace.service";

@Controller("workspace")
export class WorkspaceController {
  constructor(private readonly workspace: WorkspaceService) {}

  @Get("members")
  @Roles(WorkspaceRole.OWNER, WorkspaceRole.ADMIN)
  listMembers(@AuthCtx() ctx: AuthContext) {
    return this.workspace.listMembers(ctx);
  }

  @Patch("members/:userId/role")
  @Roles(WorkspaceRole.OWNER, WorkspaceRole.ADMIN)
  changeRole(
    @AuthCtx() ctx: AuthContext,
    @Param("userId") userId: string,
    @Body(new ZodValidationPipe(changeRoleSchema)) dto: ChangeRoleInput,
  ) {
    return this.workspace.changeRole(ctx, userId, dto.role as WorkspaceRole);
  }

  @Post("members/:userId/deactivate")
  @Roles(WorkspaceRole.OWNER, WorkspaceRole.ADMIN)
  @HttpCode(200)
  deactivate(@AuthCtx() ctx: AuthContext, @Param("userId") userId: string) {
    return this.workspace.deactivateMember(ctx, userId);
  }

  @Get("invitations")
  @Roles(WorkspaceRole.OWNER, WorkspaceRole.ADMIN)
  listInvitations(@AuthCtx() ctx: AuthContext) {
    return this.workspace.listInvitations(ctx);
  }

  @Post("invitations")
  @Roles(WorkspaceRole.OWNER, WorkspaceRole.ADMIN)
  @HttpCode(201)
  invite(
    @AuthCtx() ctx: AuthContext,
    @Body(new ZodValidationPipe(inviteMemberSchema)) dto: InviteMemberInput,
  ) {
    return this.workspace.createInvitation(ctx, dto);
  }

  @Post("invitations/:id/revoke")
  @Roles(WorkspaceRole.OWNER, WorkspaceRole.ADMIN)
  @HttpCode(200)
  revoke(@AuthCtx() ctx: AuthContext, @Param("id") id: string) {
    return this.workspace.revokeInvitation(ctx, id);
  }

  @Public()
  @Post("invitations/accept")
  @HttpCode(200)
  accept(
    @Body(new ZodValidationPipe(acceptInvitationSchema))
    dto: AcceptInvitationInput,
  ) {
    return this.workspace.acceptInvitation(dto);
  }
}
