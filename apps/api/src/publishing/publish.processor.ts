import { Processor, WorkerHost } from "@nestjs/bullmq";
import type { Job } from "bullmq";
import { PublishingService, PUBLISH_QUEUE } from "./publishing.service";

// BullMQ worker: each job publishes one PostTarget. Thin — all logic lives in
// PublishingService.processTarget (also callable directly in tests).
@Processor(PUBLISH_QUEUE)
export class PublishProcessor extends WorkerHost {
  constructor(private readonly publishing: PublishingService) {
    super();
  }

  async process(job: Job<{ targetId: string }>): Promise<void> {
    await this.publishing.processTarget(job.data.targetId);
  }
}
