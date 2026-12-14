// JWT access-token payload.
export interface JwtPayload {
  sub: string; // user id
  email: string;
}

// Shape attached to req.user by JwtAuthGuard and read via @CurrentUser().
export interface AuthenticatedUser {
  userId: string;
  email: string;
}

// Richer per-request context resolved by WorkspaceContextGuard and read via
// @AuthCtx(). Carries the workspace role and the client accounts this user may
// access — the basis for all authorization decisions.
export interface AuthContext {
  userId: string;
  email: string;
  workspaceId: string;
  role: "OWNER" | "ADMIN" | "EDITOR" | "SUPPORT";
  clientAccountIds: string[];
  isAdmin: boolean; // OWNER or ADMIN
}

export interface PublicUser {
  id: string;
  email: string;
  name: string;
}

export interface TokenPair {
  accessToken: string;
  refreshToken: string;
}

export interface AuthResult extends TokenPair {
  user: PublicUser;
}
