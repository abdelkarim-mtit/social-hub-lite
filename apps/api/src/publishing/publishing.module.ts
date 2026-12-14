import { Module } from "@nestjs/common";
import { BullModule } from "@nestjs/bullmq";
import { PublishingController } from "./publishing.controller";
import { PublishingService, PUBLISH_QUEUE } from "./publishing.service";
import { PublishProcessor } from "./publish.processor";
import { MediaModule } from "../media/media.module";

@Module({
  imports: [BullModule.registerQueue({ name: PUBLISH_QUEUE }), MediaModule],
  controllers: [PublishingController],
  providers: [PublishingService, PublishProcessor],
  exports: [PublishingService],
})
export class PublishingModule {}
