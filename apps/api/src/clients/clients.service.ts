import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import type { ClientAccount } from "@shl/database";
import type { CreateClientInput, UpdateClientInput } from "@shl/validation";
import { PrismaService } from "../prisma/prisma.service";
import { StorageService } from "../storage/storage.service";
import { sniffMime } from "../common/file-sniff";
import type { AuthContext } from "../auth/auth.types";

const AVATAR_EXT: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/gif": "gif",
};

interface ClientDto {
  id: string;
  name: string;
  description: string | null;
  avatarKey: string | null;
  avatarUrl: string | null;
  createdAt: Date;
}

interface ClientListItem extends ClientDto {
  connectionsCount: number;
}

interface ListClientsOptions {
  search?: string;
}

@Injectable()
export class ClientsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
  ) {}

  async setAvatar(
    ctx: AuthContext,
    clientId: string,
    file: Express.Multer.File | undefined,
  ): Promise<ClientDto> {
    const client = await this.findScopedOrThrow(ctx, clientId);
    if (!file?.buffer) {
      throw new BadRequestException({
        code: "NO_FILE",
        message: "Nenhum arquivo enviado",
      });
    }
    const mime = sniffMime(file.buffer);
    const ext = mime ? AVATAR_EXT[mime] : undefined;
    if (!mime || !ext) {
      throw new BadRequestException({
        code: "UNSUPPORTED_MEDIA",
        message: "Use uma imagem JPG, PNG, WebP ou GIF",
      });
    }
    if (file.size > 5 * 1024 * 1024) {
      throw new BadRequestException({
        code: "FILE_TOO_LARGE",
        message: "A imagem excede 5 MB",
      });
    }

    const key = `avatars/${clientId}.${ext}`;
    await this.storage.save(key, file.buffer);
    if (client.avatarKey && client.avatarKey !== key) {
      await this.storage.delete(client.avatarKey).catch(() => undefined);
    }
    const updated = await this.prisma.clientAccount.update({
      where: { id: clientId },
      data: { avatarKey: key },
    });
    return this.toDto(updated);
  }

  async getAvatarKey(ctx: AuthContext, clientId: string): Promise<string> {
    const client = await this.findScopedOrThrow(ctx, clientId);
    if (!client.avatarKey) {
      throw new NotFoundException({
        code: "AVATAR_NOT_FOUND",
        message: "Cliente sem avatar",
      });
    }
    return client.avatarKey;
  }

  async create(ctx: AuthContext, input: CreateClientInput): Promise<ClientDto> {
    const client = await this.prisma.clientAccount.create({
      data: {
        workspaceId: ctx.workspaceId,
        name: input.name,
        description: input.description ?? null,
      },
    });
    return this.toDto(client);
  }

  // Admins see every client in the workspace; everyone else only the clients
  // they are members of. This filtering IS the isolation — always scope here.
  // Optional case-insensitive search by name.
  async list(
    ctx: AuthContext,
    opts: ListClientsOptions = {},
  ): Promise<ClientListItem[]> {
    const clients = await this.prisma.clientAccount.findMany({
      where: {
        workspaceId: ctx.workspaceId,
        deletedAt: null,
        ...(ctx.isAdmin ? {} : { id: { in: ctx.clientAccountIds } }),
        ...(opts.search
          ? { name: { contains: opts.search, mode: "insensitive" } }
          : {}),
      },
      orderBy: { name: "asc" },
      include: { _count: { select: { connections: true } } },
    });
    return clients.map((c) => ({
      ...this.toDto(c),
      connectionsCount: c._count.connections,
    }));
  }

  async get(ctx: AuthContext, clientId: string): Promise<ClientDto> {
    return this.toDto(await this.findScopedOrThrow(ctx, clientId));
  }

  async update(
    ctx: AuthContext,
    clientId: string,
    input: UpdateClientInput,
  ): Promise<ClientDto> {
    await this.findScopedOrThrow(ctx, clientId);
    const client = await this.prisma.clientAccount.update({
      where: { id: clientId },
      data: {
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.description !== undefined
          ? { description: input.description }
          : {}),
      },
    });
    return this.toDto(client);
  }

  async remove(ctx: AuthContext, clientId: string): Promise<{ success: true }> {
    await this.findScopedOrThrow(ctx, clientId);
    // Soft-delete to keep an audit trail.
    await this.prisma.clientAccount.update({
      where: { id: clientId },
      data: { deletedAt: new Date() },
    });
    return { success: true };
  }

  // ── Client members (who can access this client) ──────────────────────────

  async listMembers(ctx: AuthContext, clientId: string) {
    await this.findScopedOrThrow(ctx, clientId);
    const members = await this.prisma.clientMember.findMany({
      where: { clientAccountId: clientId },
      include: { user: true },
    });
    return members.map((m) => ({
      userId: m.userId,
      email: m.user.email,
      name: m.user.name,
    }));
  }

  async addMember(
    ctx: AuthContext,
    clientId: string,
    userId: string,
  ): Promise<{ success: true }> {
    await this.findScopedOrThrow(ctx, clientId);
    // Target must already be a member of the workspace.
    const member = await this.prisma.workspaceMember.findFirst({
      where: { userId, workspaceId: ctx.workspaceId },
    });
    if (!member) {
      throw new BadRequestException({
        code: "USER_NOT_IN_WORKSPACE",
        message: "User does not belong to this workspace",
      });
    }
    await this.prisma.clientMember.upsert({
      where: { clientAccountId_userId: { clientAccountId: clientId, userId } },
      update: {},
      create: { workspaceId: ctx.workspaceId, clientAccountId: clientId, userId },
    });
    return { success: true };
  }

  async removeMember(
    ctx: AuthContext,
    clientId: string,
    userId: string,
  ): Promise<{ success: true }> {
    await this.findScopedOrThrow(ctx, clientId);
    await this.prisma.clientMember.deleteMany({
      where: { clientAccountId: clientId, userId, workspaceId: ctx.workspaceId },
    });
    return { success: true };
  }

  // ── Helpers ────────────────────────────────────────────────────────────────

  // Always scope by workspace; the ClientAccessGuard already checked access, but
  // we re-scope here so a bad id can never leak another workspace's row.
  private async findScopedOrThrow(
    ctx: AuthContext,
    clientId: string,
  ): Promise<ClientAccount> {
    const client = await this.prisma.clientAccount.findFirst({
      where: { id: clientId, workspaceId: ctx.workspaceId, deletedAt: null },
    });
    if (!client) {
      throw new NotFoundException({
        code: "CLIENT_NOT_FOUND",
        message: "Client not found",
      });
    }
    return client;
  }

  private toDto(client: ClientAccount): ClientDto {
    return {
      id: client.id,
      name: client.name,
      description: client.description,
      avatarKey: client.avatarKey,
      avatarUrl: client.avatarKey
        ? `/api/clients/${client.id}/avatar/raw?v=${client.updatedAt.getTime()}`
        : null,
      createdAt: client.createdAt,
    };
  }
}
