import { Logger } from "@nestjs/common";
import { JwtService } from "@nestjs/jwt";
import {
  ConnectedSocket,
  MessageBody,
  type OnGatewayConnection,
  SubscribeMessage,
  WebSocketGateway,
  WebSocketServer,
} from "@nestjs/websockets";
import { Server, Socket } from "socket.io";
import { WorkspaceRole } from "@shl/database";
import { PrismaService } from "../prisma/prisma.service";
import type { JwtPayload } from "../auth/auth.types";

function corsOrigins(): string[] {
  return (process.env.CORS_ORIGINS ?? "http://localhost:5173")
    .split(",")
    .map((o) => o.trim())
    .filter(Boolean);
}

// Pushes inbox updates to clients in real time. A socket authenticates with a
// JWT in the handshake, then subscribes to one client-account room at a time.
@WebSocketGateway({ cors: { origin: corsOrigins(), credentials: true } })
export class MessagingGateway implements OnGatewayConnection {
  @WebSocketServer() server!: Server;
  private readonly logger = new Logger("MessagingGateway");

  constructor(
    private readonly jwt: JwtService,
    private readonly prisma: PrismaService,
  ) {}

  async handleConnection(client: Socket): Promise<void> {
    try {
      const token = client.handshake.auth?.token as string | undefined;
      if (!token) throw new Error("missing token");
      const payload = await this.jwt.verifyAsync<JwtPayload>(token, {
        secret: process.env.AUTH_JWT_SECRET,
      });
      client.data.userId = payload.sub;
    } catch {
      client.disconnect();
    }
  }

  @SubscribeMessage("subscribe")
  async subscribe(
    @ConnectedSocket() client: Socket,
    @MessageBody() data: { clientId?: string },
  ): Promise<void> {
    const userId = client.data.userId as string | undefined;
    const clientId = data?.clientId;
    if (!userId || !clientId) return;

    // Authorize: must be a workspace member, and (admin or a member of the client).
    const membership = await this.prisma.workspaceMember.findFirst({
      where: { userId, workspace: { slug: "default" } },
    });
    if (!membership) return;
    const isAdmin =
      membership.role === WorkspaceRole.OWNER ||
      membership.role === WorkspaceRole.ADMIN;
    if (!isAdmin) {
      const cm = await this.prisma.clientMember.findFirst({
        where: { userId, clientAccountId: clientId },
      });
      if (!cm) return;
    }

    for (const room of client.rooms) {
      if (room.startsWith("client:")) client.leave(room);
    }
    client.join(`client:${clientId}`);
  }

  emitClientUpdate(clientId: string): void {
    this.server?.to(`client:${clientId}`).emit("updated");
  }
}
