import {
  Controller,
  ForbiddenException,
  Get,
  Param,
  Query,
  StreamableFile,
} from "@nestjs/common";
import { Public } from "../common/decorators/public.decorator";
import { MediaService } from "./media.service";
import { MediaSigningService } from "./media-signing.service";
import { StorageService } from "../storage/storage.service";

// Unauthenticated, signed access to a media asset. External platforms (Instagram)
// fetch the image from here by URL. The `exp`+`sig` query params are a
// short-lived HMAC that authorizes this single asset — nothing else is exposed.
@Controller("public/media")
export class PublicMediaController {
  constructor(
    private readonly media: MediaService,
    private readonly storage: StorageService,
    private readonly signing: MediaSigningService,
  ) {}

  @Public()
  @Get(":mediaId")
  async get(
    @Param("mediaId") mediaId: string,
    @Query("exp") exp: string,
    @Query("sig") sig: string,
  ): Promise<StreamableFile> {
    if (!this.signing.verify(mediaId, Number(exp), sig ?? "")) {
      throw new ForbiddenException({
        code: "INVALID_SIGNATURE",
        message: "Invalid or expired media link",
      });
    }
    const asset = await this.media.findByIdPublicOrThrow(mediaId);
    return new StreamableFile(this.storage.readStream(asset.storageKey), {
      type: asset.mimeType,
      disposition: "inline",
    });
  }
}
