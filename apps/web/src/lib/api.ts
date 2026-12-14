// Thin API client. Handles bearer auth, one-shot refresh on 401, and the
// backend's structured error shape. Base URL is relative "/api" (Vite proxies
// it to the backend in dev; same-origin in prod).

const BASE = (import.meta.env.VITE_API_URL as string | undefined) ?? "/api";

const ACCESS_KEY = "shl.accessToken";
const REFRESH_KEY = "shl.refreshToken";

export class ApiRequestError extends Error {
  constructor(
    public code: string,
    message: string,
    public status: number,
    public details?: unknown,
  ) {
    super(message);
  }
}

export function getAccessToken(): string | null {
  try {
    return localStorage.getItem(ACCESS_KEY);
  } catch {
    return null;
  }
}

export function getRefreshToken(): string | null {
  try {
    return localStorage.getItem(REFRESH_KEY);
  } catch {
    return null;
  }
}

export function setTokens(accessToken: string, refreshToken: string): void {
  try {
    localStorage.setItem(ACCESS_KEY, accessToken);
    localStorage.setItem(REFRESH_KEY, refreshToken);
  } catch {
    /* ignore storage errors */
  }
}

export function clearTokens(): void {
  try {
    localStorage.removeItem(ACCESS_KEY);
    localStorage.removeItem(REFRESH_KEY);
  } catch {
    /* ignore */
  }
}

async function parse<T>(res: Response): Promise<T> {
  const text = await res.text();
  const body = text ? JSON.parse(text) : undefined;
  if (!res.ok) {
    const err = body?.error ?? {};
    throw new ApiRequestError(
      err.code ?? "ERROR",
      err.message ?? "Erro inesperado",
      res.status,
      err.details,
    );
  }
  return body as T;
}

// Dedupe concurrent refreshes: refresh rotates the token, so two in-flight
// refreshes with the same token would make the second one fail. Share one.
let refreshInFlight: Promise<boolean> | null = null;

async function tryRefresh(): Promise<boolean> {
  if (refreshInFlight) return refreshInFlight;
  refreshInFlight = (async () => {
    const refreshToken = getRefreshToken();
    if (!refreshToken) return false;
    const res = await fetch(`${BASE}/auth/refresh`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ refreshToken }),
    });
    if (!res.ok) {
      clearTokens();
      return false;
    }
    const data = (await res.json()) as {
      accessToken: string;
      refreshToken: string;
    };
    setTokens(data.accessToken, data.refreshToken);
    return true;
  })().finally(() => {
    refreshInFlight = null;
  });
  return refreshInFlight;
}

interface RequestOptions {
  method?: string;
  body?: unknown;
  auth?: boolean; // default true
}

export async function apiFetch<T>(
  path: string,
  opts: RequestOptions = {},
): Promise<T> {
  const { method = "GET", body, auth = true } = opts;

  const run = async (): Promise<Response> => {
    const headers: Record<string, string> = {};
    if (body !== undefined) headers["content-type"] = "application/json";
    if (auth) {
      const token = getAccessToken();
      if (token) headers["authorization"] = `Bearer ${token}`;
    }
    return fetch(`${BASE}${path}`, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  };

  let res = await run();
  if (res.status === 401 && auth && getRefreshToken()) {
    const ok = await tryRefresh();
    if (ok) res = await run();
  }
  return parse<T>(res);
}

// Multipart upload (FormData — do NOT set content-type; the browser sets the boundary).
export async function uploadFile<T>(path: string, file: File): Promise<T> {
  const form = new FormData();
  form.append("file", file);

  const run = async (): Promise<Response> => {
    const token = getAccessToken();
    return fetch(`${BASE}${path}`, {
      method: "POST",
      headers: token ? { authorization: `Bearer ${token}` } : {},
      body: form,
    });
  };

  let res = await run();
  if (res.status === 401 && getRefreshToken()) {
    if (await tryRefresh()) res = await run();
  }
  return parse<T>(res);
}

// Fetch a protected binary (e.g. a media raw URL) with auth and return an object URL.
// The caller is responsible for revoking it. `fullPath` already starts with "/api".
export async function fetchBlobUrl(fullPath: string): Promise<string> {
  const token = getAccessToken();
  const res = await fetch(fullPath, {
    headers: token ? { authorization: `Bearer ${token}` } : {},
  });
  if (!res.ok) {
    throw new ApiRequestError("MEDIA_ERROR", "Failed to load media", res.status);
  }
  return URL.createObjectURL(await res.blob());
}
