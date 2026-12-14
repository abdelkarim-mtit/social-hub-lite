import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
} from "@nestjs/common";
import { WorkspaceRole } from "@shl/database";
import { createArticleSchema, type CreateArticleInput } from "@shl/validation";
import { AuthCtx } from "../common/decorators/auth-ctx.decorator";
import { Roles } from "../common/decorators/roles.decorator";
import { ClientAccessGuard } from "../common/guards/client-access.guard";
import { ZodValidationPipe } from "../common/pipes/zod-validation.pipe";
import type { AuthContext } from "../auth/auth.types";
import { ArticlesService } from "./articles.service";

@Controller("clients/:clientId/articles")
@UseGuards(ClientAccessGuard)
export class ArticlesController {
  constructor(private readonly articles: ArticlesService) {}

  @Get()
  list(
    @AuthCtx() ctx: AuthContext,
    @Param("clientId") clientId: string,
    @Query("status") status?: string,
  ) {
    return this.articles.listArticles(ctx, clientId, status);
  }

  @Get(":articleId")
  get(
    @AuthCtx() ctx: AuthContext,
    @Param("clientId") clientId: string,
    @Param("articleId") articleId: string,
  ) {
    return this.articles.getArticle(ctx, clientId, articleId);
  }

  @Post()
  @Roles(WorkspaceRole.OWNER, WorkspaceRole.ADMIN, WorkspaceRole.EDITOR)
  @HttpCode(201)
  create(
    @AuthCtx() ctx: AuthContext,
    @Param("clientId") clientId: string,
    @Body(new ZodValidationPipe(createArticleSchema)) dto: CreateArticleInput,
  ) {
    return this.articles.createArticle(ctx, clientId, dto);
  }

  @Patch(":articleId")
  @Roles(WorkspaceRole.OWNER, WorkspaceRole.ADMIN, WorkspaceRole.EDITOR)
  update(
    @AuthCtx() ctx: AuthContext,
    @Param("clientId") clientId: string,
    @Param("articleId") articleId: string,
    @Body(new ZodValidationPipe(createArticleSchema)) dto: CreateArticleInput,
  ) {
    return this.articles.updateArticle(ctx, clientId, articleId, dto);
  }

  @Post(":articleId/publish")
  @Roles(WorkspaceRole.OWNER, WorkspaceRole.ADMIN, WorkspaceRole.EDITOR)
  @HttpCode(200)
  publish(
    @AuthCtx() ctx: AuthContext,
    @Param("clientId") clientId: string,
    @Param("articleId") articleId: string,
  ) {
    return this.articles.publishNow(ctx, clientId, articleId);
  }

  @Post(":articleId/cancel")
  @Roles(WorkspaceRole.OWNER, WorkspaceRole.ADMIN, WorkspaceRole.EDITOR)
  @HttpCode(200)
  cancel(
    @AuthCtx() ctx: AuthContext,
    @Param("clientId") clientId: string,
    @Param("articleId") articleId: string,
  ) {
    return this.articles.cancelArticle(ctx, clientId, articleId);
  }
}
