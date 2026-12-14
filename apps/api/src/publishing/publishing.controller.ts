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
import { createPostSchema, type CreatePostInput } from "@shl/validation";
import { AuthCtx } from "../common/decorators/auth-ctx.decorator";
import { Roles } from "../common/decorators/roles.decorator";
import { ClientAccessGuard } from "../common/guards/client-access.guard";
import { ZodValidationPipe } from "../common/pipes/zod-validation.pipe";
import type { AuthContext } from "../auth/auth.types";
import { PublishingService } from "./publishing.service";

@Controller("clients/:clientId/posts")
@UseGuards(ClientAccessGuard)
export class PublishingController {
  constructor(private readonly publishing: PublishingService) {}

  @Get()
  list(
    @AuthCtx() ctx: AuthContext,
    @Param("clientId") clientId: string,
    @Query("status") status?: string,
  ) {
    return this.publishing.listPosts(ctx, clientId, status);
  }

  @Get(":postId")
  get(
    @AuthCtx() ctx: AuthContext,
    @Param("clientId") clientId: string,
    @Param("postId") postId: string,
  ) {
    return this.publishing.getPost(ctx, clientId, postId);
  }

  // EDITOR and up can publish directly (no approval — locked decision).
  @Post()
  @Roles(WorkspaceRole.OWNER, WorkspaceRole.ADMIN, WorkspaceRole.EDITOR)
  @HttpCode(201)
  create(
    @AuthCtx() ctx: AuthContext,
    @Param("clientId") clientId: string,
    @Body(new ZodValidationPipe(createPostSchema)) dto: CreatePostInput,
  ) {
    return this.publishing.createPost(ctx, clientId, dto);
  }

  // Edit a draft (text, media, targets, per-network captions).
  @Patch(":postId")
  @Roles(WorkspaceRole.OWNER, WorkspaceRole.ADMIN, WorkspaceRole.EDITOR)
  update(
    @AuthCtx() ctx: AuthContext,
    @Param("clientId") clientId: string,
    @Param("postId") postId: string,
    @Body(new ZodValidationPipe(createPostSchema)) dto: CreatePostInput,
  ) {
    return this.publishing.updateDraft(ctx, clientId, postId, dto);
  }

  @Post(":postId/publish")
  @Roles(WorkspaceRole.OWNER, WorkspaceRole.ADMIN, WorkspaceRole.EDITOR)
  @HttpCode(200)
  publish(
    @AuthCtx() ctx: AuthContext,
    @Param("clientId") clientId: string,
    @Param("postId") postId: string,
  ) {
    return this.publishing.publishNow(ctx, clientId, postId);
  }

  @Post(":postId/cancel")
  @Roles(WorkspaceRole.OWNER, WorkspaceRole.ADMIN, WorkspaceRole.EDITOR)
  @HttpCode(200)
  cancel(
    @AuthCtx() ctx: AuthContext,
    @Param("clientId") clientId: string,
    @Param("postId") postId: string,
  ) {
    return this.publishing.cancelPost(ctx, clientId, postId);
  }
}
