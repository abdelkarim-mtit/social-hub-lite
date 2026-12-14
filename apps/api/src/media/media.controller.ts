import {
  Controller,
  Delete,
  Get,
  Param,
  Post,
  StreamableFile,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from "@nestjs/common";
import { FileInterceptor } from "@nestjs/platform-express";
import { WorkspaceRole } from "@shl/database";
import { AuthCtx } from "../common/decorators/auth-ctx.decorator";
import { Roles } from "../common/decorators/roles.decorator";
import { ClientAccessGuard } from "../common/guards/client-access.guard";
import type { AuthContext } from "../auth/auth.types";
import { MediaService } from "./media.service";
import { StorageService } from "../storage/storage.service";

@Controller("clients/:clientId/media")
@UseGuards(ClientAccessGuard)
export class MediaController {
  constructor(
    private readonly media: MediaService,
    private readonly storage: StorageService,
  ) {}

  @Get()
  list(@AuthCtx() ctx: AuthContext, @Param("clientId") clientId: string) {
    return this.media.list(ctx, clientId);
  }

  @Post()
  @Roles(WorkspaceRole.OWNER, WorkspaceRole.ADMIN, WorkspaceRole.EDITOR)
  @UseInterceptors(
    FileInterceptor("file", { limits: { fileSize: 300 * 1024 * 1024 } }),
  )
  upload(
    @AuthCtx() ctx: AuthContext,
    @Param("clientId") clientId: string,
    @UploadedFile() file: Express.Multer.File,
  ) {
    return this.media.upload(ctx, clientId, file);
  }

  @Get(":mediaId/raw")
  async raw(
    @AuthCtx() ctx: AuthContext,
    @Param("clientId") clientId: string,
    @Param("mediaId") mediaId: string,
  ): Promise<StreamableFile> {
    const asset = await this.media.findScopedOrThrow(ctx, clientId, mediaId);
    return new StreamableFile(this.storage.readStream(asset.storageKey), {
      type: asset.mimeType,
      disposition: "inline",
    });
  }

  @Delete(":mediaId")
  @Roles(WorkspaceRole.OWNER, WorkspaceRole.ADMIN, WorkspaceRole.EDITOR)
  remove(
    @AuthCtx() ctx: AuthContext,
    @Param("clientId") clientId: string,
    @Param("mediaId") mediaId: string,
  ) {
    return this.media.remove(ctx, clientId, mediaId);
  }
}
