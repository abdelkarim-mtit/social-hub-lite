import { Module } from "@nestjs/common";
import { BullModule } from "@nestjs/bullmq";
import { ArticlesController } from "./articles.controller";
import { ArticlesService, ARTICLE_QUEUE } from "./articles.service";
import { ArticleProcessor } from "./article.processor";
import { MediaModule } from "../media/media.module";

@Module({
  imports: [BullModule.registerQueue({ name: ARTICLE_QUEUE }), MediaModule],
  controllers: [ArticlesController],
  providers: [ArticlesService, ArticleProcessor],
  exports: [ArticlesService],
})
export class ArticlesModule {}
