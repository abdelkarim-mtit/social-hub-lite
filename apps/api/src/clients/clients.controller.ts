import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Patch,
  Post,
  Query,
  StreamableFile,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from "@nestjs/common";
import { FileInterceptor } from "@nestjs/platform-express";
import { WorkspaceRole } from "@shl/database";
import {
  createClientSchema,
  grantClientAccessSchema,
  updateClientSchema,
  type CreateClientInput,
  type GrantClientAccessInput,
  type UpdateClientInput,
} from "@shl/validation";
import { AuthCtx } from "../common/decorators/auth-ctx.decorator";
import { Roles } from "../common/decorators/roles.decorator";
import { ClientAccessGuard } from "../common/guards/client-access.guard";
import { ZodValidationPipe } from "../common/pipes/zod-validation.pipe";
import type { AuthContext } from "../auth/auth.types";
import { ClientsService } from "./clients.service";
import { StorageService } from "../storage/storage.service";

const EXT_MIME: Record<string, string> = {
  jpg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  gif: "image/gif",
};

@Controller("clients")
export class ClientsController {
  constructor(
    private readonly clients: ClientsService,
    private readonly storage: StorageService,
  ) {}

  @Post()
  @Roles(WorkspaceRole.OWNER, WorkspaceRole.ADMIN)
  @HttpCode(201)
  create(
    @AuthCtx() ctx: AuthContext,
    @Body(new ZodValidationPipe(createClientSchema)) dto: CreateClientInput,
  ) {
    return this.clients.create(ctx, dto);
  }

  // Scoped per role inside the service (admins: all; others: their clients).
  // Optional ?q= searches by name.
  @Get()
  list(@AuthCtx() ctx: AuthContext, @Query("q") q?: string) {
    const search = typeof q === "string" ? q.trim() : "";
    return this.clients.list(ctx, { search: search || undefined });
  }

  @Get(":clientId")
  @UseGuards(ClientAccessGuard)
  get(@AuthCtx() ctx: AuthContext, @Param("clientId") clientId: string) {
    return this.clients.get(ctx, clientId);
  }

  @Patch(":clientId")
  @Roles(WorkspaceRole.OWNER, WorkspaceRole.ADMIN)
  @UseGuards(ClientAccessGuard)
  update(
    @AuthCtx() ctx: AuthContext,
    @Param("clientId") clientId: string,
    @Body(new ZodValidationPipe(updateClientSchema)) dto: UpdateClientInput,
  ) {
    return this.clients.update(ctx, clientId, dto);
  }

  @Delete(":clientId")
  @Roles(WorkspaceRole.OWNER, WorkspaceRole.ADMIN)
  @UseGuards(ClientAccessGuard)
  @HttpCode(200)
  remove(@AuthCtx() ctx: AuthContext, @Param("clientId") clientId: string) {
    return this.clients.remove(ctx, clientId);
  }

  @Post(":clientId/avatar")
  @Roles(WorkspaceRole.OWNER, WorkspaceRole.ADMIN)
  @UseGuards(ClientAccessGuard)
  @UseInterceptors(
    FileInterceptor("file", { limits: { fileSize: 5 * 1024 * 1024 } }),
  )
  setAvatar(
    @AuthCtx() ctx: AuthContext,
    @Param("clientId") clientId: string,
    @UploadedFile() file: Express.Multer.File,
  ) {
    return this.clients.setAvatar(ctx, clientId, file);
  }

  @Get(":clientId/avatar/raw")
  @UseGuards(ClientAccessGuard)
  async avatar(
    @AuthCtx() ctx: AuthContext,
    @Param("clientId") clientId: string,
  ): Promise<StreamableFile> {
    const key = await this.clients.getAvatarKey(ctx, clientId);
    const ext = key.split(".").pop() ?? "";
    return new StreamableFile(this.storage.readStream(key), {
      type: EXT_MIME[ext] ?? "application/octet-stream",
      disposition: "inline",
    });
  }

  @Get(":clientId/members")
  @Roles(WorkspaceRole.OWNER, WorkspaceRole.ADMIN)
  @UseGuards(ClientAccessGuard)
  listMembers(
    @AuthCtx() ctx: AuthContext,
    @Param("clientId") clientId: string,
  ) {
    return this.clients.listMembers(ctx, clientId);
  }

  @Post(":clientId/members")
  @Roles(WorkspaceRole.OWNER, WorkspaceRole.ADMIN)
  @UseGuards(ClientAccessGuard)
  @HttpCode(200)
  addMember(
    @AuthCtx() ctx: AuthContext,
    @Param("clientId") clientId: string,
    @Body(new ZodValidationPipe(grantClientAccessSchema))
    dto: GrantClientAccessInput,
  ) {
    return this.clients.addMember(ctx, clientId, dto.userId);
  }

  @Delete(":clientId/members/:userId")
  @Roles(WorkspaceRole.OWNER, WorkspaceRole.ADMIN)
  @UseGuards(ClientAccessGuard)
  @HttpCode(200)
  removeMember(
    @AuthCtx() ctx: AuthContext,
    @Param("clientId") clientId: string,
    @Param("userId") userId: string,
  ) {
    return this.clients.removeMember(ctx, clientId, userId);
  }
}
