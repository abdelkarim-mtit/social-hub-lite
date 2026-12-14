import { Processor, WorkerHost } from "@nestjs/bullmq";
import type { Job } from "bullmq";
import { ArticlesService, ARTICLE_QUEUE } from "./articles.service";

// BullMQ worker: each job publishes one ArticleTarget. Thin — all logic lives in
// ArticlesService.processTarget (also callable directly in tests).
@Processor(ARTICLE_QUEUE)
export class ArticleProcessor extends WorkerHost {
  constructor(private readonly articles: ArticlesService) {
    super();
  }

  async process(job: Job<{ targetId: string }>): Promise<void> {
    await this.articles.processTarget(job.data.targetId);
  }
}
