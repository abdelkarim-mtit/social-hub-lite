import { randomBytes } from "node:crypto";
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { hash as argonHash } from "@node-rs/argon2";
import { InvitationStatus, WorkspaceRole } from "@shl/database";
import type {
  AcceptInvitationInput,
  InviteMemberInput,
} from "@shl/validation";
import { PrismaService } from "../prisma/prisma.service";
import type { AuthContext } from "../auth/auth.types";

@Injectable()
export class WorkspaceService {
  constructor(private readonly prisma: PrismaService) {}

  async listMembers(ctx: AuthContext) {
    const members = await this.prisma.workspaceMember.findMany({
      where: { workspaceId: ctx.workspaceId },
      include: { user: true },
      orderBy: { createdAt: "asc" },
    });
    return members.map((m) => ({
      userId: m.userId,
      email: m.user.email,
      name: m.user.name,
      role: m.role,
      isActive: m.user.isActive,
    }));
  }

  async changeRole(
    ctx: AuthContext,
    targetUserId: string,
    role: WorkspaceRole,
  ): Promise<{ success: true }> {
    // Only an OWNER may grant or touch the OWNER role.
    if (role === WorkspaceRole.OWNER && ctx.role !== WorkspaceRole.OWNER) {
      throw new ForbiddenException({
        code: "ONLY_OWNER_ASSIGNS_OWNER",
        message: "Apenas um OWNER pode atribuir o papel OWNER",
      });
    }

    const target = await this.prisma.workspaceMember.findFirst({
      where: { userId: targetUserId, workspaceId: ctx.workspaceId },
    });
    if (!target) {
      throw new NotFoundException({
        code: "MEMBER_NOT_FOUND",
        message: "Member not found",
      });
    }

    if (target.role === WorkspaceRole.OWNER && ctx.role !== WorkspaceRole.OWNER) {
      throw new ForbiddenException({
        code: "CANNOT_MODIFY_OWNER",
        message: "Apenas um OWNER pode alterar outro OWNER",
      });
    }

    // Never leave the workspace without an OWNER.
    if (target.role === WorkspaceRole.OWNER && role !== WorkspaceRole.OWNER) {
      const owners = await this.prisma.workspaceMember.count({
        where: { workspaceId: ctx.workspaceId, role: WorkspaceRole.OWNER },
      });
      if (owners <= 1) {
        throw new BadRequestException({
          code: "LAST_OWNER",
          message: "Cannot demote the last OWNER",
        });
      }
    }

    await this.prisma.workspaceMember.update({
      where: { id: target.id },
      data: { role },
    });
    return { success: true };
  }

  async deactivateMember(
    ctx: AuthContext,
    targetUserId: string,
  ): Promise<{ success: true }> {
    if (targetUserId === ctx.userId) {
      throw new BadRequestException({
        code: "CANNOT_DEACTIVATE_SELF",
        message: "You cannot deactivate yourself",
      });
    }
    const target = await this.prisma.workspaceMember.findFirst({
      where: { userId: targetUserId, workspaceId: ctx.workspaceId },
    });
    if (!target) {
      throw new NotFoundException({
        code: "MEMBER_NOT_FOUND",
        message: "Member not found",
      });
    }
    if (target.role === WorkspaceRole.OWNER) {
      throw new ForbiddenException({
        code: "CANNOT_DEACTIVATE_OWNER",
        message: "Cannot deactivate an OWNER",
      });
    }

    await this.prisma.$transaction([
      this.prisma.user.update({
        where: { id: targetUserId },
        data: { isActive: false },
      }),
      this.prisma.session.updateMany({
        where: { userId: targetUserId, revokedAt: null },
        data: { revokedAt: new Date() },
      }),
    ]);
    return { success: true };
  }

  // ── Invitations ──────────────────────────────────────────────────────────

  async createInvitation(ctx: AuthContext, input: InviteMemberInput) {
    const existingUser = await this.prisma.user.findUnique({
      where: { email: input.email },
    });
    if (existingUser) {
      const alreadyMember = await this.prisma.workspaceMember.findFirst({
        where: { userId: existingUser.id, workspaceId: ctx.workspaceId },
      });
      if (alreadyMember) {
        throw new ConflictException({
          code: "ALREADY_MEMBER",
          message: "This user is already a workspace member",
        });
      }
    }

    const token = randomBytes(32).toString("base64url");
    const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000); // 7 dias
    const invitation = await this.prisma.workspaceInvitation.create({
      data: {
        workspaceId: ctx.workspaceId,
        email: input.email,
        role: input.role as WorkspaceRole,
        token,
        invitedById: ctx.userId,
        expiresAt,
      },
    });

    // No email infra yet: the token is returned so it can be shared manually.
    return {
      id: invitation.id,
      email: invitation.email,
      role: invitation.role,
      expiresAt: invitation.expiresAt,
      token,
    };
  }

  async listInvitations(ctx: AuthContext) {
    const invitations = await this.prisma.workspaceInvitation.findMany({
      where: { workspaceId: ctx.workspaceId, status: InvitationStatus.PENDING },
      orderBy: { createdAt: "desc" },
    });
    return invitations.map((i) => ({
      id: i.id,
      email: i.email,
      role: i.role,
      expiresAt: i.expiresAt,
      createdAt: i.createdAt,
    }));
  }

  async revokeInvitation(
    ctx: AuthContext,
    invitationId: string,
  ): Promise<{ success: true }> {
    const invitation = await this.prisma.workspaceInvitation.findFirst({
      where: { id: invitationId, workspaceId: ctx.workspaceId },
    });
    if (!invitation) {
      throw new NotFoundException({
        code: "INVITATION_NOT_FOUND",
        message: "Invitation not found",
      });
    }
    await this.prisma.workspaceInvitation.update({
      where: { id: invitation.id },
      data: { status: InvitationStatus.REVOKED },
    });
    return { success: true };
  }

  // Public: accept an invitation, creating the user if needed.
  async acceptInvitation(
    input: AcceptInvitationInput,
  ): Promise<{ success: true }> {
    const invitation = await this.prisma.workspaceInvitation.findUnique({
      where: { token: input.token },
    });
    if (
      !invitation ||
      invitation.status !== InvitationStatus.PENDING ||
      invitation.expiresAt.getTime() < Date.now()
    ) {
      throw new BadRequestException({
        code: "INVALID_INVITATION",
        message: "Invalid or expired invitation",
      });
    }

    let user = await this.prisma.user.findUnique({
      where: { email: invitation.email },
    });
    if (!user) {
      const passwordHash = await argonHash(input.password);
      user = await this.prisma.user.create({
        data: {
          email: invitation.email,
          name: input.name,
          passwordHash,
        },
      });
    }

    await this.prisma.workspaceMember.upsert({
      where: {
        workspaceId_userId: {
          workspaceId: invitation.workspaceId,
          userId: user.id,
        },
      },
      update: { role: invitation.role },
      create: {
        workspaceId: invitation.workspaceId,
        userId: user.id,
        role: invitation.role,
      },
    });
    await this.prisma.workspaceInvitation.update({
      where: { id: invitation.id },
      data: { status: InvitationStatus.ACCEPTED },
    });
    return { success: true };
  }
}
