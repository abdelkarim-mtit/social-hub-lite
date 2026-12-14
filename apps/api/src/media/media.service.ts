import { randomUUID } from "node:crypto";
import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { MediaType, type MediaAsset } from "@shl/database";
import { PrismaService } from "../prisma/prisma.service";
import { StorageService } from "../storage/storage.service";
import { sniffMime } from "../common/file-sniff";
import type { AuthContext } from "../auth/auth.types";

interface AllowedSpec {
  ext: string;
  type: MediaType;
  maxBytes: number;
}

const MB = 1024 * 1024;
const ALLOWED: Record<string, AllowedSpec> = {
  "image/jpeg": { ext: "jpg", type: MediaType.IMAGE, maxBytes: 15 * MB },
  "image/png": { ext: "png", type: MediaType.IMAGE, maxBytes: 15 * MB },
  "image/gif": { ext: "gif", type: MediaType.IMAGE, maxBytes: 15 * MB },
  "image/webp": { ext: "webp", type: MediaType.IMAGE, maxBytes: 15 * MB },
  "video/mp4": { ext: "mp4", type: MediaType.VIDEO, maxBytes: 300 * MB },
  "video/quicktime": { ext: "mov", type: MediaType.VIDEO, maxBytes: 300 * MB },
};

@Injectable()
export class MediaService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
  ) {}

  async upload(
    ctx: AuthContext,
    clientId: string,
    file: Express.Multer.File | undefined,
  ) {
    if (!file?.buffer) {
      throw new BadRequestException({
        code: "NO_FILE",
        message: "Nenhum arquivo enviado",
      });
    }
    const detected = sniffMime(file.buffer);
    const spec = detected ? ALLOWED[detected] : undefined;
    if (!detected || !spec) {
      throw new BadRequestException({
        code: "UNSUPPORTED_MEDIA",
        message: "Unsupported format (use JPG, PNG, GIF, WebP, MP4 or MOV)",
      });
    }
    if (file.size > spec.maxBytes) {
      throw new BadRequestException({
        code: "FILE_TOO_LARGE",
        message: `Arquivo excede o limite de ${Math.round(spec.maxBytes / MB)} MB`,
      });
    }

    const id = randomUUID();
    const key = `${clientId}/${id}.${spec.ext}`;
    await this.storage.save(key, file.buffer);

    const asset = await this.prisma.mediaAsset.create({
      data: {
        workspaceId: ctx.workspaceId,
        clientAccountId: clientId,
        type: spec.type,
        storageKey: key,
        fileName: (file.originalname || `arquivo.${spec.ext}`).slice(0, 200),
        mimeType: detected,
        sizeBytes: file.size,
      },
    });
    return this.toDto(asset);
  }

  async list(ctx: AuthContext, clientId: string) {
    const assets = await this.prisma.mediaAsset.findMany({
      where: {
        clientAccountId: clientId,
        workspaceId: ctx.workspaceId,
        deletedAt: null,
      },
      orderBy: { createdAt: "desc" },
    });
    return assets.map((a) => this.toDto(a));
  }

  async findScopedOrThrow(ctx: AuthContext, clientId: string, mediaId: string) {
    const asset = await this.prisma.mediaAsset.findFirst({
      where: {
        id: mediaId,
        clientAccountId: clientId,
        workspaceId: ctx.workspaceId,
        deletedAt: null,
      },
    });
    if (!asset) {
      throw new NotFoundException({
        code: "MEDIA_NOT_FOUND",
        message: "Media not found",
      });
    }
    return asset;
  }

  // Lookup by id only — for the signed public route (the HMAC signature is the
  // authorization, so no client/workspace scoping here).
  async findByIdPublicOrThrow(mediaId: string) {
    const asset = await this.prisma.mediaAsset.findFirst({
      where: { id: mediaId, deletedAt: null },
    });
    if (!asset) {
      throw new NotFoundException({
        code: "MEDIA_NOT_FOUND",
        message: "Media not found",
      });
    }
    return asset;
  }

  async remove(
    ctx: AuthContext,
    clientId: string,
    mediaId: string,
  ): Promise<{ success: true }> {
    const asset = await this.findScopedOrThrow(ctx, clientId, mediaId);
    await this.prisma.mediaAsset.update({
      where: { id: asset.id },
      data: { deletedAt: new Date() },
    });
    await this.storage.delete(asset.storageKey).catch(() => undefined);
    return { success: true };
  }

  toDto(asset: MediaAsset) {
    return {
      id: asset.id,
      type: asset.type,
      fileName: asset.fileName,
      mimeType: asset.mimeType,
      sizeBytes: asset.sizeBytes,
      createdAt: asset.createdAt,
      url: `/api/clients/${asset.clientAccountId}/media/${asset.id}/raw`,
    };
  }
}
