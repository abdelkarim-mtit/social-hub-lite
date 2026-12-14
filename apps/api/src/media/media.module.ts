import { Module } from "@nestjs/common";
import { MediaController } from "./media.controller";
import { PublicMediaController } from "./public-media.controller";
import { MediaService } from "./media.service";
import { MediaSigningService } from "./media-signing.service";

@Module({
  controllers: [MediaController, PublicMediaController],
  providers: [MediaService, MediaSigningService],
  exports: [MediaService, MediaSigningService],
})
export class MediaModule {}
