import { Module } from "@nestjs/common";
import {
  MessagingController,
  QuickRepliesController,
} from "./messaging.controller";
import { MessagingService } from "./messaging.service";
import { MessagingGateway } from "./messaging.gateway";
import { MessagingSyncService } from "./messaging-sync.service";

@Module({
  controllers: [MessagingController, QuickRepliesController],
  providers: [MessagingService, MessagingGateway, MessagingSyncService],
  exports: [MessagingService],
})
export class MessagingModule {}
