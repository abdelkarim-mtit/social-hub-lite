import { createContext, useContext, useEffect, useState, useCallback } from "react";
import {
  apiFetch,
  clearTokens,
  getAccessToken,
  getRefreshToken,
  setTokens,
} from "@/lib/api";
import type { AuthResult, MeResponse, PublicUser, WorkspaceRole } from "@/types";

interface AuthContextValue {
  user: PublicUser | null;
  role: WorkspaceRole | null;
  clientAccountIds: string[];
  isAdmin: boolean;
  loading: boolean;
  login: (email: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<PublicUser | null>(null);
  const [role, setRole] = useState<WorkspaceRole | null>(null);
  const [clientAccountIds, setClientAccountIds] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);

  const loadMe = useCallback(async () => {
    const me = await apiFetch<MeResponse>("/auth/me");
    setUser(me.user);
    setRole(me.memberships[0]?.role ?? null);
    setClientAccountIds(me.clientAccountIds);
  }, []);

  useEffect(() => {
    if (!getAccessToken()) {
      setLoading(false);
      return;
    }
    loadMe()
      .catch(() => {
        clearTokens();
        setUser(null);
      })
      .finally(() => setLoading(false));
  }, [loadMe]);

  const login = useCallback(
    async (email: string, password: string) => {
      const result = await apiFetch<AuthResult>("/auth/login", {
        method: "POST",
        body: { email, password },
        auth: false,
      });
      setTokens(result.accessToken, result.refreshToken);
      await loadMe();
    },
    [loadMe],
  );

  const logout = useCallback(async () => {
    const refreshToken = getRefreshToken();
    if (refreshToken) {
      await apiFetch("/auth/logout", {
        method: "POST",
        body: { refreshToken },
        auth: false,
      }).catch(() => undefined); // best-effort
    }
    clearTokens();
    setUser(null);
    setRole(null);
    setClientAccountIds([]);
  }, []);

  const isAdmin = role === "OWNER" || role === "ADMIN";

  return (
    <AuthContext.Provider
      value={{ user, role, clientAccountIds, isAdmin, loading, login, logout }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used within AuthProvider");
  return ctx;
}
