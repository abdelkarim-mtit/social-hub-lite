import { createHash, randomBytes } from "node:crypto";
import {
  BadRequestException,
  ConflictException,
  Injectable,
  InternalServerErrorException,
  Logger,
  NotFoundException,
  UnauthorizedException,
} from "@nestjs/common";
import { JwtService } from "@nestjs/jwt";
import { hash as argonHash, verify as argonVerify } from "@node-rs/argon2";
import { WorkspaceRole, type User } from "@shl/database";
import type { LoginInput, RegisterInput } from "@shl/validation";
import { PrismaService } from "../prisma/prisma.service";
import type { AuthResult, PublicUser, TokenPair } from "./auth.types";

@Injectable()
export class AuthService {
  private readonly logger = new Logger("AuthService");

  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
  ) {}

  // ── Public API ───────────────────────────────────────────────────────────

  async register(input: RegisterInput): Promise<AuthResult> {
    const existing = await this.prisma.user.findUnique({
      where: { email: input.email },
    });
    if (existing) {
      throw new ConflictException({
        code: "EMAIL_IN_USE",
        message: "This email is already in use",
      });
    }

    const workspace = await this.prisma.workspace.findUnique({
      where: { slug: "default" },
    });
    if (!workspace) {
      // Seed must have run; fail loudly rather than create orphaned users.
      throw new InternalServerErrorException({
        code: "WORKSPACE_MISSING",
        message: "Default workspace not found (run the seed)",
      });
    }

    // First user bootstraps as OWNER; everyone else joins as EDITOR.
    const memberCount = await this.prisma.workspaceMember.count({
      where: { workspaceId: workspace.id },
    });
    const role = memberCount === 0 ? WorkspaceRole.OWNER : WorkspaceRole.EDITOR;

    const passwordHash = await argonHash(input.password);
    const user = await this.prisma.user.create({
      data: {
        email: input.email,
        name: input.name,
        passwordHash,
        workspaceMemberships: { create: { workspaceId: workspace.id, role } },
      },
    });

    const tokens = await this.issueSession(user);
    return { user: this.toPublicUser(user), ...tokens };
  }

  async login(input: LoginInput): Promise<AuthResult> {
    const user = await this.prisma.user.findUnique({
      where: { email: input.email },
    });
    // Same error whether the user is missing or the password is wrong.
    if (!user) {
      throw new UnauthorizedException({
        code: "INVALID_CREDENTIALS",
        message: "Invalid credentials",
      });
    }
    if (!user.isActive) {
      throw new UnauthorizedException({
        code: "ACCOUNT_DISABLED",
        message: "Conta desativada",
      });
    }
    const ok = await argonVerify(user.passwordHash, input.password);
    if (!ok) {
      throw new UnauthorizedException({
        code: "INVALID_CREDENTIALS",
        message: "Invalid credentials",
      });
    }

    const tokens = await this.issueSession(user);
    return { user: this.toPublicUser(user), ...tokens };
  }

  async refresh(refreshToken: string): Promise<AuthResult> {
    const session = await this.prisma.session.findUnique({
      where: { refreshTokenHash: this.sha256(refreshToken) },
      include: { user: true },
    });
    if (
      !session ||
      session.revokedAt !== null ||
      session.expiresAt.getTime() < Date.now()
    ) {
      throw new UnauthorizedException({
        code: "INVALID_REFRESH",
        message: "Invalid or expired session",
      });
    }

    // Rotate: revoke the used token and issue a fresh session.
    await this.prisma.session.update({
      where: { id: session.id },
      data: { revokedAt: new Date() },
    });
    const tokens = await this.issueSession(session.user);
    return { user: this.toPublicUser(session.user), ...tokens };
  }

  async logout(refreshToken: string): Promise<{ success: true }> {
    await this.prisma.session.updateMany({
      where: { refreshTokenHash: this.sha256(refreshToken), revokedAt: null },
      data: { revokedAt: new Date() },
    });
    return { success: true };
  }

  async requestPasswordReset(
    email: string,
  ): Promise<{ success: true; devToken?: string }> {
    const user = await this.prisma.user.findUnique({ where: { email } });
    // Always succeed to avoid leaking which e-mails exist.
    if (!user) return { success: true };

    const token = this.newOpaqueToken();
    const expiresAt = new Date(Date.now() + 60 * 60 * 1000); // 1h
    await this.prisma.passwordResetToken.create({
      data: { userId: user.id, tokenHash: this.sha256(token), expiresAt },
    });

    // No email infra yet: expose the token in non-production for testing only.
    if (process.env.NODE_ENV !== "production") {
      this.logger.warn(`Password reset token for ${email}: ${token}`);
      return { success: true, devToken: token };
    }
    return { success: true };
  }

  async resetPassword(
    token: string,
    password: string,
  ): Promise<{ success: true }> {
    const record = await this.prisma.passwordResetToken.findUnique({
      where: { tokenHash: this.sha256(token) },
    });
    if (
      !record ||
      record.usedAt !== null ||
      record.expiresAt.getTime() < Date.now()
    ) {
      throw new BadRequestException({
        code: "INVALID_RESET_TOKEN",
        message: "Invalid or expired reset token",
      });
    }

    const passwordHash = await argonHash(password);
    await this.prisma.$transaction([
      this.prisma.user.update({
        where: { id: record.userId },
        data: { passwordHash },
      }),
      this.prisma.passwordResetToken.update({
        where: { id: record.id },
        data: { usedAt: new Date() },
      }),
      // Revoke all sessions so old refresh tokens stop working.
      this.prisma.session.updateMany({
        where: { userId: record.userId, revokedAt: null },
        data: { revokedAt: new Date() },
      }),
    ]);
    return { success: true };
  }

  async changePassword(
    userId: string,
    currentPassword: string,
    newPassword: string,
  ): Promise<{ success: true }> {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) {
      throw new NotFoundException({
        code: "USER_NOT_FOUND",
        message: "User not found",
      });
    }
    const ok = await argonVerify(user.passwordHash, currentPassword);
    if (!ok) {
      throw new UnauthorizedException({
        code: "INVALID_CURRENT_PASSWORD",
        message: "Senha atual incorreta",
      });
    }
    const passwordHash = await argonHash(newPassword);
    await this.prisma.user.update({
      where: { id: userId },
      data: { passwordHash },
    });
    return { success: true };
  }

  async me(userId: string): Promise<{
    user: PublicUser;
    memberships: { workspaceId: string; role: WorkspaceRole }[];
    clientAccountIds: string[];
  }> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      include: {
        workspaceMemberships: true,
        clientMemberships: true,
      },
    });
    if (!user) {
      throw new NotFoundException({
        code: "USER_NOT_FOUND",
        message: "User not found",
      });
    }
    return {
      user: this.toPublicUser(user),
      memberships: user.workspaceMemberships.map((m) => ({
        workspaceId: m.workspaceId,
        role: m.role,
      })),
      clientAccountIds: user.clientMemberships.map((c) => c.clientAccountId),
    };
  }

  // ── Helpers ────────────────────────────────────────────────────────────────

  private async issueSession(user: User): Promise<TokenPair> {
    const accessToken = await this.jwt.signAsync(
      { sub: user.id, email: user.email },
      {
        secret: process.env.AUTH_JWT_SECRET,
        expiresIn: Number(process.env.AUTH_ACCESS_TOKEN_TTL ?? 900),
      },
    );

    const refreshToken = this.newOpaqueToken();
    const ttl = Number(process.env.AUTH_REFRESH_TOKEN_TTL ?? 2592000);
    await this.prisma.session.create({
      data: {
        userId: user.id,
        refreshTokenHash: this.sha256(refreshToken),
        expiresAt: new Date(Date.now() + ttl * 1000),
      },
    });

    return { accessToken, refreshToken };
  }

  private toPublicUser(user: User): PublicUser {
    return { id: user.id, email: user.email, name: user.name };
  }

  private newOpaqueToken(): string {
    return randomBytes(48).toString("base64url");
  }

  private sha256(value: string): string {
    return createHash("sha256").update(value).digest("hex");
  }
}
