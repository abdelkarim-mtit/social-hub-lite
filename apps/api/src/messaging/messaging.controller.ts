import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Post,
  Query,
  UseGuards,
} from "@nestjs/common";
import { ConversationStatus, WorkspaceRole } from "@shl/database";
import {
  conversationStatusSchema,
  createQuickReplySchema,
  replyMessageSchema,
  type ConversationStatusInput,
  type CreateQuickReplyInput,
  type ReplyMessageInput,
} from "@shl/validation";
import { AuthCtx } from "../common/decorators/auth-ctx.decorator";
import { Roles } from "../common/decorators/roles.decorator";
import { ClientAccessGuard } from "../common/guards/client-access.guard";
import { ZodValidationPipe } from "../common/pipes/zod-validation.pipe";
import type { AuthContext } from "../auth/auth.types";
import { MessagingService } from "./messaging.service";

@Controller("clients/:clientId/conversations")
@UseGuards(ClientAccessGuard)
export class MessagingController {
  constructor(private readonly messaging: MessagingService) {}

  @Get()
  list(
    @AuthCtx() ctx: AuthContext,
    @Param("clientId") clientId: string,
    @Query("status") status?: string,
  ) {
    return this.messaging.listConversations(ctx, clientId, status);
  }

  @Post("sync")
  @Roles(WorkspaceRole.OWNER, WorkspaceRole.ADMIN, WorkspaceRole.SUPPORT)
  @HttpCode(200)
  sync(@AuthCtx() ctx: AuthContext, @Param("clientId") clientId: string) {
    return this.messaging.sync(ctx, clientId);
  }

  @Get(":conversationId/messages")
  messages(
    @AuthCtx() ctx: AuthContext,
    @Param("clientId") clientId: string,
    @Param("conversationId") conversationId: string,
  ) {
    return this.messaging.listMessages(ctx, clientId, conversationId);
  }

  @Post(":conversationId/messages")
  @Roles(WorkspaceRole.OWNER, WorkspaceRole.ADMIN, WorkspaceRole.SUPPORT)
  @HttpCode(201)
  reply(
    @AuthCtx() ctx: AuthContext,
    @Param("clientId") clientId: string,
    @Param("conversationId") conversationId: string,
    @Body(new ZodValidationPipe(replyMessageSchema)) dto: ReplyMessageInput,
  ) {
    return this.messaging.reply(ctx, clientId, conversationId, dto.text);
  }

  @Post(":conversationId/status")
  @Roles(WorkspaceRole.OWNER, WorkspaceRole.ADMIN, WorkspaceRole.SUPPORT)
  @HttpCode(200)
  setStatus(
    @AuthCtx() ctx: AuthContext,
    @Param("clientId") clientId: string,
    @Param("conversationId") conversationId: string,
    @Body(new ZodValidationPipe(conversationStatusSchema))
    dto: ConversationStatusInput,
  ) {
    return this.messaging.setConversationStatus(
      ctx,
      clientId,
      conversationId,
      dto.status as ConversationStatus,
    );
  }
}

@Controller("clients/:clientId/quick-replies")
@UseGuards(ClientAccessGuard)
export class QuickRepliesController {
  constructor(private readonly messaging: MessagingService) {}

  @Get()
  list(@AuthCtx() ctx: AuthContext, @Param("clientId") clientId: string) {
    return this.messaging.listQuickReplies(ctx, clientId);
  }

  @Post()
  @Roles(WorkspaceRole.OWNER, WorkspaceRole.ADMIN, WorkspaceRole.SUPPORT)
  @HttpCode(201)
  create(
    @AuthCtx() ctx: AuthContext,
    @Param("clientId") clientId: string,
    @Body(new ZodValidationPipe(createQuickReplySchema))
    dto: CreateQuickReplyInput,
  ) {
    return this.messaging.createQuickReply(ctx, clientId, dto);
  }

  @Delete(":id")
  @Roles(WorkspaceRole.OWNER, WorkspaceRole.ADMIN, WorkspaceRole.SUPPORT)
  @HttpCode(200)
  remove(
    @AuthCtx() ctx: AuthContext,
    @Param("clientId") clientId: string,
    @Param("id") id: string,
  ) {
    return this.messaging.deleteQuickReply(ctx, clientId, id);
  }
}
