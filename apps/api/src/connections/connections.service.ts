import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { ConnectionStatus, type Prisma } from "@shl/database";
import { DEFAULT_MAX_TEXT_LENGTH, type ConnectConnectionInput } from "@shl/validation";
import { PrismaService } from "../prisma/prisma.service";
import { AdapterRegistry } from "../integrations/adapter.registry";
import { DestinationRequiredError } from "../integrations/platform-adapter";
import { CryptoService } from "../integrations/crypto.service";
import { OAuthStateService } from "./oauth-state.service";
import type { AuthContext } from "../auth/auth.types";

type ConnectionWithPlatform = Prisma.SocialConnectionGetPayload<{
  include: { platform: true };
}>;

@Injectable()
export class ConnectionsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly registry: AdapterRegistry,
    private readonly crypto: CryptoService,
    private readonly oauthState: OAuthStateService,
  ) {}

  private oauthRedirectUri(): string {
    const base =
      process.env.OAUTH_REDIRECT_BASE ?? "http://localhost:3001/api";
    return `${base}/connections/oauth/callback`;
  }

  // Platform catalog. `implemented` tells the UI which can actually connect now;
  // `oauth`/`configured` drive the OAuth redirect flow.
  async listPlatforms() {
    const platforms = await this.prisma.socialPlatform.findMany({
      orderBy: { name: "asc" },
    });
    return platforms.map((p) => {
      const implemented = this.registry.has(p.key);
      const adapter = implemented ? this.registry.get(p.key) : null;
      const oauth = Boolean(adapter?.oauth);
      return {
        id: p.id,
        key: p.key,
        name: p.name,
        isEnabled: p.isEnabled,
        implemented,
        oauth,
        configured: oauth ? Boolean(adapter?.oauth?.isConfigured()) : true,
        capabilities: p.capabilities,
      };
    });
  }

  // Build the provider authorization URL to redirect the user to.
  async oauthStart(ctx: AuthContext, clientId: string, platformKey: string) {
    const platform = await this.prisma.socialPlatform.findUnique({
      where: { key: platformKey },
    });
    if (!platform || !this.registry.has(platformKey)) {
      throw new NotFoundException({
        code: "PLATFORM_NOT_FOUND",
        message: "Platform not found",
      });
    }
    const adapter = this.registry.get(platformKey);
    if (!adapter.oauth) {
      throw new BadRequestException({
        code: "NOT_OAUTH",
        message: "This platform does not use OAuth",
      });
    }
    if (!adapter.oauth.isConfigured()) {
      throw new BadRequestException({
        code: "OAUTH_NOT_CONFIGURED",
        message: "OAuth app credentials not configured on the server",
      });
    }
    const state = await this.oauthState.sign({
      userId: ctx.userId,
      workspaceId: ctx.workspaceId,
      clientId,
      platformKey,
    });
    const url = adapter.oauth.getAuthorizationUrl({
      redirectUri: this.oauthRedirectUri(),
      state,
    });
    return { url };
  }

  // Handle the provider callback: verify state, exchange code, store connection.
  // Returns the client id so the caller can redirect back to the app.
  async oauthCallback(code: string, stateToken: string): Promise<string> {
    const state = await this.oauthState.verify(stateToken);
    if (!state) {
      throw new BadRequestException({
        code: "INVALID_STATE",
        message: "Invalid or expired state",
      });
    }
    const platform = await this.prisma.socialPlatform.findUnique({
      where: { key: state.platformKey },
    });
    if (!platform || !this.registry.has(state.platformKey)) {
      throw new NotFoundException({
        code: "PLATFORM_NOT_FOUND",
        message: "Platform not found",
      });
    }
    const adapter = this.registry.get(state.platformKey);
    if (!adapter.oauth) {
      throw new BadRequestException({ code: "NOT_OAUTH", message: "Sem OAuth" });
    }

    const result = await adapter.oauth.exchangeCode({
      code,
      redirectUri: this.oauthRedirectUri(),
    });
    const encryptedCredentials = this.crypto.encrypt(result.credentials);

    await this.prisma.socialConnection.upsert({
      where: {
        clientAccountId_platformId_externalId: {
          clientAccountId: state.clientId,
          platformId: platform.id,
          externalId: result.externalId,
        },
      },
      update: {
        displayName: result.displayName,
        handle: result.handle,
        avatarUrl: result.avatarUrl,
        encryptedCredentials,
        status: ConnectionStatus.CONNECTED,
        deletedAt: null,
        lastVerifiedAt: new Date(),
      },
      create: {
        workspaceId: state.workspaceId,
        clientAccountId: state.clientId,
        platformId: platform.id,
        externalId: result.externalId,
        displayName: result.displayName,
        handle: result.handle,
        avatarUrl: result.avatarUrl,
        encryptedCredentials,
        status: ConnectionStatus.CONNECTED,
        lastVerifiedAt: new Date(),
      },
    });
    return state.clientId;
  }

  async listForClient(ctx: AuthContext, clientId: string) {
    const connections = await this.prisma.socialConnection.findMany({
      where: {
        clientAccountId: clientId,
        workspaceId: ctx.workspaceId,
        deletedAt: null,
      },
      include: { platform: true },
      orderBy: { createdAt: "asc" },
    });
    return connections.map((c) => this.toDto(c));
  }

  async connect(
    ctx: AuthContext,
    clientId: string,
    input: ConnectConnectionInput,
  ) {
    const platform = await this.prisma.socialPlatform.findUnique({
      where: { key: input.platformKey },
    });
    if (!platform) {
      throw new NotFoundException({
        code: "PLATFORM_NOT_FOUND",
        message: "Platform not found",
      });
    }
    if (!platform.isEnabled) {
      throw new BadRequestException({
        code: "PLATFORM_DISABLED",
        message: "Platform not available yet",
      });
    }

    const adapter = this.registry.get(platform.key); // throws if unsupported

    let result;
    try {
      result = await adapter.connect({
        handle: input.handle,
        appPassword: input.appPassword,
        destinationId: input.destinationId,
      });
    } catch (err) {
      if (err instanceof DestinationRequiredError) {
        throw new ConflictException({
          code: "DESTINATION_REQUIRED",
          message: err.message,
          details: { destinations: err.destinations },
        });
      }
      // Honest failure — never store a fake/invalid connection.
      throw new BadRequestException({
        code: "CONNECTION_FAILED",
        message:
          err instanceof Error
            ? `Não foi possível conectar: ${err.message}`
            : "Could not connect",
      });
    }

    const encryptedCredentials = this.crypto.encrypt(result.credentials);
    const connection = await this.prisma.socialConnection.upsert({
      where: {
        clientAccountId_platformId_externalId: {
          clientAccountId: clientId,
          platformId: platform.id,
          externalId: result.externalId,
        },
      },
      update: {
        displayName: result.displayName,
        handle: result.handle,
        avatarUrl: result.avatarUrl,
        encryptedCredentials,
        status: ConnectionStatus.CONNECTED,
        deletedAt: null,
        lastVerifiedAt: new Date(),
      },
      create: {
        workspaceId: ctx.workspaceId,
        clientAccountId: clientId,
        platformId: platform.id,
        externalId: result.externalId,
        displayName: result.displayName,
        handle: result.handle,
        avatarUrl: result.avatarUrl,
        encryptedCredentials,
        status: ConnectionStatus.CONNECTED,
        lastVerifiedAt: new Date(),
      },
      include: { platform: true },
    });
    return this.toDto(connection);
  }

  // Re-check a connection's credentials and update its status.
  async verify(ctx: AuthContext, clientId: string, connectionId: string) {
    const conn = await this.prisma.socialConnection.findFirst({
      where: {
        id: connectionId,
        clientAccountId: clientId,
        workspaceId: ctx.workspaceId,
        deletedAt: null,
      },
      include: { platform: true },
    });
    if (!conn) {
      throw new NotFoundException({
        code: "CONNECTION_NOT_FOUND",
        message: "Connection not found",
      });
    }

    let ok = false;
    // Credentials refreshed during the check (e.g. a rotated Bluesky session).
    let refreshedCredentials: string | null = null;
    if (conn.encryptedCredentials && this.registry.has(conn.platform.key)) {
      const adapter = this.registry.get(conn.platform.key);
      const ref = {
        externalId: conn.externalId,
        credentials: this.crypto.decrypt(conn.encryptedCredentials),
      };
      try {
        if (adapter.reverify) {
          const result = await adapter.reverify(ref);
          ok = result.ok;
          refreshedCredentials = result.credentials;
        } else {
          ok = await adapter.verify(ref);
        }
      } catch {
        ok = false;
      }
    }

    const updated = await this.prisma.socialConnection.update({
      where: { id: conn.id },
      data: {
        status: ok ? ConnectionStatus.CONNECTED : ConnectionStatus.NEEDS_REAUTH,
        ...(ok ? { lastVerifiedAt: new Date() } : {}),
        // Persist the rotated session so the next check uses the fresh token.
        ...(refreshedCredentials
          ? { encryptedCredentials: this.crypto.encrypt(refreshedCredentials) }
          : {}),
      },
      include: { platform: true },
    });
    return this.toDto(updated);
  }

  async disconnect(
    ctx: AuthContext,
    clientId: string,
    connectionId: string,
  ): Promise<{ success: true }> {
    const connection = await this.findScopedOrThrow(ctx, clientId, connectionId);
    await this.prisma.socialConnection.update({
      where: { id: connection.id },
      data: { status: ConnectionStatus.DISCONNECTED, deletedAt: new Date() },
    });
    return { success: true };
  }

  private async findScopedOrThrow(
    ctx: AuthContext,
    clientId: string,
    connectionId: string,
  ) {
    const connection = await this.prisma.socialConnection.findFirst({
      where: {
        id: connectionId,
        clientAccountId: clientId,
        workspaceId: ctx.workspaceId,
        deletedAt: null,
      },
    });
    if (!connection) {
      throw new NotFoundException({
        code: "CONNECTION_NOT_FOUND",
        message: "Connection not found",
      });
    }
    return connection;
  }

  // NEVER expose encryptedCredentials.
  private toDto(c: ConnectionWithPlatform) {
    const caps = c.platform.capabilities as { maxTextLength?: number } | null;
    return {
      id: c.id,
      platformKey: c.platform.key,
      platformName: c.platform.name,
      externalId: c.externalId,
      displayName: c.displayName,
      handle: c.handle,
      avatarUrl: c.avatarUrl,
      status: c.status,
      maxTextLength: caps?.maxTextLength ?? DEFAULT_MAX_TEXT_LENGTH,
      maxImages: this.registry.has(c.platform.key)
        ? this.registry.get(c.platform.key).maxImages
        : 0,
      lastVerifiedAt: c.lastVerifiedAt,
      createdAt: c.createdAt,
    };
  }
}
