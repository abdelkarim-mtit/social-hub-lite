import { Injectable } from "@nestjs/common";
import { JwtService } from "@nestjs/jwt";

export interface OAuthState {
  userId: string;
  workspaceId: string;
  clientId: string;
  platformKey: string;
}

// Signs the OAuth `state` parameter (anti-CSRF) so the callback can trust who
// started the flow. Short-lived (10 min).
@Injectable()
export class OAuthStateService {
  constructor(private readonly jwt: JwtService) {}

  sign(state: OAuthState): Promise<string> {
    return this.jwt.signAsync(state, {
      secret: process.env.AUTH_JWT_SECRET,
      expiresIn: 600,
    });
  }

  async verify(token: string): Promise<OAuthState | null> {
    try {
      return await this.jwt.verifyAsync<OAuthState>(token, {
        secret: process.env.AUTH_JWT_SECRET,
      });
    } catch {
      return null;
    }
  }
}
