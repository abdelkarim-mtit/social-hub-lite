import { useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useTranslation } from "react-i18next";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Plug,
  Trash2,
  CheckCircle2,
  AlertTriangle,
  RefreshCw,
  RotateCcw,
} from "lucide-react";
import {
  connectConnectionSchema,
  type ConnectConnectionInput,
} from "@shl/validation";
import { apiFetch, ApiRequestError } from "@/lib/api";
import { useAuth } from "@/providers/AuthProvider";
import { useClients } from "@/providers/ClientProvider";
import { useToast } from "@/providers/ToastProvider";
import type { Connection, Platform } from "@/types";
import {
  Badge,
  Button,
  Card,
  EmptyState,
  Input,
  Label,
  LoadingState,
} from "@/components/ui";
import { ConfirmDialog } from "@/components/ConfirmDialog";

// Status → translation key + colour.
const CONN_STATUS: Record<string, { key: string; className: string }> = {
  CONNECTED: { key: "connections.statusConnected", className: "text-success" },
  NEEDS_REAUTH: { key: "connections.statusReauth", className: "text-warning" },
  ERROR: { key: "connections.statusError", className: "text-danger" },
  DISCONNECTED: { key: "connections.statusDisconnected", className: "text-text-subtle" },
};

// Per-platform labels/hints for the connect form (English; help text is universal).
const CONNECT_UI: Record<
  string,
  {
    handleLabel: string;
    handlePlaceholder: string;
    secretLabel: string;
    secretPlaceholder: string;
    hint: React.ReactNode;
  }
> = {
  bluesky: {
    handleLabel: "Handle",
    handlePlaceholder: "you.bsky.social",
    secretLabel: "App password",
    secretPlaceholder: "xxxx-xxxx-xxxx-xxxx",
    hint: (
      <>
        Create an <strong>app password</strong> in Bluesky → Settings → App
        Passwords (not your main password).
      </>
    ),
  },
  mastodon: {
    handleLabel: "Instance",
    handlePlaceholder: "mastodon.social",
    secretLabel: "Access token",
    secretPlaceholder: "your access token",
    hint: (
      <>
        In Mastodon → Preferences → <strong>Development</strong> → new application
        (read + write scopes) → copy the <strong>access token</strong>.
      </>
    ),
  },
  pixelfed: {
    handleLabel: "Instance",
    handlePlaceholder: "pixelfed.social",
    secretLabel: "Access token",
    secretPlaceholder: "your access token",
    hint: (
      <>
        In Pixelfed → Settings → <strong>Applications</strong> → new application
        (read + write) → copy the <strong>access token</strong>. (Pixelfed
        requires an image in the post.)
      </>
    ),
  },
  telegram: {
    handleLabel: "Chat ID or @channel",
    handlePlaceholder: "@my_channel or -1001234567890",
    secretLabel: "Bot token",
    secretPlaceholder: "123456:ABC-DEF...",
    hint: (
      <>
        Create a bot with <strong>@BotFather</strong> (copy the token), add it as
        an <strong>administrator</strong> of the channel, and enter the @channel
        (or the chat id).
      </>
    ),
  },
  meta_instagram: {
    handleLabel: "IG Business account ID (optional)",
    handlePlaceholder: "17841400000000000 (or leave blank)",
    secretLabel: "Access token",
    secretPlaceholder: "your Graph API access token",
    hint: (
      <>
        Paste an <strong>access token</strong> with{" "}
        <strong>instagram_content_publish</strong>. Works with a{" "}
        <strong>Business</strong> account linked to a Page <em>or</em> a{" "}
        <strong>Creator</strong> account via Instagram Login (no Page). We detect
        the account from the token; if it reaches several, you choose which one. Publishing an image requires a reachable{" "}
        <code>PUBLIC_MEDIA_BASE_URL</code>. (A personal account must be switched to
        Creator — free — first.)
      </>
    ),
  },
  pinterest: {
    handleLabel: "Username (for reference)",
    handlePlaceholder: "your_username",
    secretLabel: "Access token",
    secretPlaceholder: "pina_...",
    hint: (
      <>
        Generate an <strong>access token</strong> in the Pinterest developer
        portal (<strong>boards:read</strong> and <strong>pins:write</strong>{" "}
        scopes) and paste it here. If you have several boards, you choose which one
        receives the Pins. Requires an image.
      </>
    ),
  },
  meta_facebook: {
    handleLabel: "Page (for reference)",
    handlePlaceholder: "my page",
    secretLabel: "Access token",
    secretPlaceholder: "User or Page token",
    hint: (
      <>
        Paste an <strong>access token</strong> with{" "}
        <strong>pages_manage_posts</strong> — a User token (we list your Pages) or
        a single <strong>Page</strong> token. If it manages several Pages, you choose
        which one to connect.
      </>
    ),
  },
  linkedin: {
    handleLabel: "Name (for reference)",
    handlePlaceholder: "your name",
    secretLabel: "Access token",
    secretPlaceholder: "your access token",
    hint: (
      <>
        Generate an <strong>access token</strong> with the{" "}
        <strong>w_member_social</strong> scope and paste it here. Publishes text
        posts to your profile.
      </>
    ),
  },
  dev_to: {
    handleLabel: "Username (for reference)",
    handlePlaceholder: "your_username (optional)",
    secretLabel: "API key",
    secretPlaceholder: "your dev.to API key",
    hint: (
      <>
        On dev.to go to <strong>Settings → Extensions → DEV Community API Keys</strong>,
        generate a key and paste it here. We detect your account from the key. Used
        to publish <strong>articles</strong> (Markdown) from the Articles tab.
      </>
    ),
  },
  hashnode: {
    handleLabel: "Username (for reference)",
    handlePlaceholder: "your_username (optional)",
    secretLabel: "Personal Access Token",
    secretPlaceholder: "your Hashnode PAT",
    hint: (
      <>
        In Hashnode go to <strong>Settings → Developer → Personal Access Tokens</strong>,
        generate a token and paste it here. We use your first publication. Used to
        publish <strong>articles</strong> (Markdown) from the Articles tab.
      </>
    ),
  },
};

interface Destination {
  id: string;
  name: string;
}

// The API answers DESTINATION_REQUIRED when the credential reaches several places.
function destinationsFrom(err: unknown): Destination[] | null {
  if (!(err instanceof ApiRequestError) || err.code !== "DESTINATION_REQUIRED") {
    return null;
  }
  return (err.details as { destinations?: Destination[] } | undefined)?.destinations ?? null;
}

export function ConnectionsPage() {
  const { t } = useTranslation();
  const toast = useToast();
  const { isAdmin } = useAuth();
  const { selectedClientId, selectedClient } = useClients();
  const queryClient = useQueryClient();
  const [connecting, setConnecting] = useState<Platform | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  // Offered by the API when the credential reaches several Pages/boards.
  const [destinations, setDestinations] = useState<Destination[]>([]);
  const [destinationId, setDestinationId] = useState("");
  const [disconnecting, setDisconnecting] = useState<Connection | null>(null);
  const [reconnectingFor, setReconnectingFor] = useState<Connection | null>(null);
  const [banner, setBanner] = useState<{ type: "success" | "error"; text: string } | null>(null);

  // Handle the OAuth callback return (?oauth=success|error).
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const oauth = params.get("oauth");
    if (oauth === "success") {
      setBanner({ type: "success", text: t("connections.bannerSuccess") });
    } else if (oauth === "error") {
      setBanner({ type: "error", text: t("connections.bannerError") });
    }
    if (oauth) window.history.replaceState({}, "", "/conexoes");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const platformsQuery = useQuery({
    queryKey: ["platforms"],
    queryFn: () => apiFetch<Platform[]>("/platforms"),
  });
  const connectionsQuery = useQuery({
    queryKey: ["connections", selectedClientId],
    queryFn: () => apiFetch<Connection[]>(`/clients/${selectedClientId}/connections`),
    enabled: !!selectedClientId,
  });

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<ConnectConnectionInput>({
    resolver: zodResolver(connectConnectionSchema),
    defaultValues: { platformKey: "bluesky" },
  });

  // The offered destinations belong to one credential; drop them when it changes.
  const clearDestinations = () => {
    setDestinations([]);
    setDestinationId("");
  };

  const connectMutation = useMutation({
    mutationFn: (input: ConnectConnectionInput) =>
      apiFetch<Connection>(`/clients/${selectedClientId}/connections`, {
        method: "POST",
        body: input,
      }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["connections", selectedClientId] });
      await queryClient.invalidateQueries({ queryKey: ["clients"] });
      reset({ platformKey: "bluesky", handle: "", appPassword: "" });
      setConnecting(null);
      setReconnectingFor(null);
      clearDestinations();
      toast.success(t("toast.connected"));
    },
    onError: (err) => {
      const offered = destinationsFrom(err);
      if (offered) {
        setDestinations(offered);
        setDestinationId("");
        return;
      }
      setFormError(
        err instanceof ApiRequestError ? err.message : t("connections.connectError"),
      );
    },
  });

  const verifyMutation = useMutation({
    mutationFn: (id: string) =>
      apiFetch(`/clients/${selectedClientId}/connections/${id}/verify`, {
        method: "POST",
      }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["connections", selectedClientId] });
      toast.success(t("toast.verified"));
    },
    onError: (err) =>
      toast.error(err instanceof ApiRequestError ? err.message : t("toast.actionFailed")),
  });

  const disconnectMutation = useMutation({
    mutationFn: (id: string) =>
      apiFetch(`/clients/${selectedClientId}/connections/${id}`, { method: "DELETE" }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["connections", selectedClientId] });
      await queryClient.invalidateQueries({ queryKey: ["clients"] });
      setDisconnecting(null);
      toast.success(t("toast.disconnected"));
    },
    onError: (err) =>
      toast.error(err instanceof ApiRequestError ? err.message : t("toast.actionFailed")),
  });

  const openConnect = (p: Platform) => {
    setFormError(null);
    setReconnectingFor(null);
    clearDestinations();
    reset({ platformKey: p.key, handle: "", appPassword: "" });
    setConnecting(p);
  };

  // Re-enter credentials for an existing connection. The backend upserts by
  // account id, so reconnecting the same account updates it in place.
  const openReconnect = (c: Connection) => {
    const platform = platforms.find((p) => p.key === c.platformKey);
    if (!platform) return;
    if (platform.oauth) {
      startOAuth(platform); // OAuth platforms re-auth through the provider
      return;
    }
    setFormError(null);
    setReconnectingFor(c);
    clearDestinations();
    // Only Bluesky/Telegram store a handle that matches the form's first field;
    // Mastodon/Pixelfed's field is the instance (not stored), so leave it blank.
    const prefillHandle =
      c.platformKey === "bluesky" || c.platformKey === "telegram"
        ? c.handle ?? ""
        : "";
    reset({ platformKey: c.platformKey, handle: prefillHandle, appPassword: "" });
    setConnecting(platform);
  };

  const startOAuth = async (p: Platform) => {
    setBanner(null);
    try {
      const { url } = await apiFetch<{ url: string }>(
        `/clients/${selectedClientId}/connections/oauth/${p.key}/start`,
      );
      window.location.href = url; // redirect the browser to the provider
    } catch (err) {
      setBanner({
        type: "error",
        text: err instanceof ApiRequestError ? err.message : t("connections.oauthError"),
      });
    }
  };

  if (!selectedClient) {
    return (
      <EmptyState
        title={t("connections.selectClient")}
        description={t("connections.selectClientHint")}
      />
    );
  }

  const connections = connectionsQuery.data ?? [];
  const platforms = platformsQuery.data ?? [];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold text-text">{t("connections.title")}</h1>
        <p className="text-sm text-text-muted">
          {t("connections.subtitle", { name: selectedClient.name })}
        </p>
      </div>

      {banner && (
        <div
          className={
            "rounded-md border px-3 py-2 text-sm " +
            (banner.type === "success"
              ? "border-success/30 bg-success/10 text-success"
              : "border-danger/30 bg-danger/10 text-danger")
          }
        >
          {banner.text}
        </div>
      )}

      {/* Conexões ativas */}
      {connectionsQuery.isLoading ? (
        <LoadingState />
      ) : connections.length === 0 ? (
        <EmptyState
          title={t("connections.noneTitle")}
          description={isAdmin ? t("connections.noneAdmin") : t("connections.noneMember")}
        />
      ) : (
        <div className="space-y-2">
          {connections.map((c) => {
            const st = CONN_STATUS[c.status] ?? {
              key: "",
              className: "text-text-subtle",
            };
            const healthy = c.status === "CONNECTED";
            return (
              <Card key={c.id} className="flex items-center justify-between gap-2 py-3">
                <div className="flex min-w-0 items-center gap-3">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-bg-subtle">
                    {healthy ? (
                      <CheckCircle2 className="h-5 w-5 text-success" />
                    ) : (
                      <AlertTriangle className="h-5 w-5 text-warning" />
                    )}
                  </div>
                  <div className="min-w-0">
                    <p className="truncate font-medium text-text">
                      {c.displayName ?? c.handle ?? c.platformName}
                    </p>
                    <p className="truncate text-xs text-text-subtle">
                      {c.platformName}
                      {c.handle ? ` · @${c.handle}` : ""} ·{" "}
                      <span className={st.className}>{st.key ? t(st.key) : c.status}</span>
                    </p>
                  </div>
                </div>
                {isAdmin && (
                  <div className="flex shrink-0 items-center gap-1">
                    {/* Re-verify only THIS connection (loading is per-connection). */}
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => verifyMutation.mutate(c.id)}
                      loading={
                        verifyMutation.isPending && verifyMutation.variables === c.id
                      }
                      disabled={verifyMutation.isPending}
                      aria-label={t("connections.verifyAria")}
                      title={t("connections.verify")}
                    >
                      <RefreshCw className="h-4 w-4" />
                    </Button>
                    {/* Unhealthy connections get a prominent Reconnect button. */}
                    {healthy ? (
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => openReconnect(c)}
                        aria-label={t("connections.reconnect")}
                        title={t("connections.reconnectAria")}
                      >
                        <RotateCcw className="h-4 w-4" />
                      </Button>
                    ) : (
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => openReconnect(c)}
                        title={t("connections.reconnectAria")}
                      >
                        <RotateCcw className="h-4 w-4" />
                        {t("connections.reconnect")}
                      </Button>
                    )}
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => setDisconnecting(c)}
                      aria-label={t("connections.disconnect")}
                    >
                      <Trash2 className="h-4 w-4 text-danger" />
                    </Button>
                  </div>
                )}
              </Card>
            );
          })}
        </div>
      )}

      {/* Catálogo de plataformas */}
      <div>
        <h2 className="mb-2 text-sm font-medium text-text-muted">
          {t("connections.available")}
        </h2>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          {platforms.map((p) => {
            const canConnect =
              p.implemented && (p.oauth ? p.configured : p.isEnabled);
            const needsConfig = p.implemented && p.oauth && !p.configured;
            return (
              <Card key={p.id} className="flex items-center justify-between py-3">
                <div className="flex items-center gap-2">
                  <Plug className="h-4 w-4 text-text-muted" />
                  <span className="font-medium text-text">{p.name}</span>
                </div>
                {canConnect ? (
                  isAdmin ? (
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => (p.oauth ? startOAuth(p) : openConnect(p))}
                    >
                      {p.oauth ? t("connections.connectOAuth") : t("connections.connect")}
                    </Button>
                  ) : (
                    <Badge>{t("connections.badgeAvailable")}</Badge>
                  )
                ) : needsConfig ? (
                  <Badge>{t("connections.badgeConfigureEnv")}</Badge>
                ) : (
                  <Badge>{t("connections.badgeSoon")}</Badge>
                )}
              </Card>
            );
          })}
        </div>
      </div>

      {/* Formulário de conexão (adaptado à plataforma) */}
      {connecting && isAdmin && (
        <Card>
          <h3 className="mb-1 font-medium text-text">
            {reconnectingFor
              ? t("connections.reconnectTitle", { name: connecting.name })
              : t("connections.connectTitle", { name: connecting.name })}
          </h3>
          {reconnectingFor && (
            <p className="mb-1 text-xs text-warning">
              {t("connections.reconnectNote", {
                account:
                  reconnectingFor.displayName ??
                  (reconnectingFor.handle
                    ? `@${reconnectingFor.handle}`
                    : connecting.name),
              })}
            </p>
          )}
          <p className="mb-4 text-xs text-text-muted">
            {CONNECT_UI[connecting.key]?.hint}
          </p>
          <form
            onSubmit={handleSubmit((v) => {
              setFormError(null);
              connectMutation.mutate({
                ...v,
                destinationId: destinationId || undefined,
              });
            })}
            className="space-y-4"
            noValidate
          >
            <input type="hidden" {...register("platformKey")} />
            <div>
              <Label htmlFor="handle">
                {CONNECT_UI[connecting.key]?.handleLabel ?? "Identifier"}
              </Label>
              <Input
                id="handle"
                placeholder={CONNECT_UI[connecting.key]?.handlePlaceholder}
                {...register("handle", { onChange: clearDestinations })}
              />
              {errors.handle && (
                <p className="mt-1 text-xs text-danger">{t(errors.handle.message ?? "")}</p>
              )}
            </div>
            <div>
              <Label htmlFor="appPassword">
                {CONNECT_UI[connecting.key]?.secretLabel ?? "Credential"}
              </Label>
              <Input
                id="appPassword"
                type="password"
                placeholder={CONNECT_UI[connecting.key]?.secretPlaceholder}
                {...register("appPassword", { onChange: clearDestinations })}
              />
              {errors.appPassword && (
                <p className="mt-1 text-xs text-danger">{t(errors.appPassword.message ?? "")}</p>
              )}
            </div>
            {destinations.length > 0 && (
              <div>
                <Label htmlFor="destinationId">{t("connections.destinationLabel")}</Label>
                <select
                  id="destinationId"
                  value={destinationId}
                  onChange={(e) => setDestinationId(e.target.value)}
                  aria-describedby="destinationHint"
                  className="h-9 w-full rounded-md border border-border bg-surface px-3 text-base text-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <option value="">{t("connections.destinationPlaceholder")}</option>
                  {destinations.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name} ({d.id})
                    </option>
                  ))}
                </select>
                <p id="destinationHint" role="status" className="mt-1 text-xs text-text-muted">
                  {t("connections.destinationHint", { client: selectedClient.name })}
                </p>
              </div>
            )}
            {formError && <p className="text-sm text-danger">{formError}</p>}
            <div className="flex gap-2">
              <Button
                type="submit"
                size="sm"
                loading={isSubmitting || connectMutation.isPending}
                disabled={destinations.length > 0 && !destinationId}
              >
                {t("connections.connect")}
              </Button>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => {
                  setConnecting(null);
                  setReconnectingFor(null);
                  setFormError(null);
                  clearDestinations();
                }}
              >
                {t("common.cancel")}
              </Button>
            </div>
          </form>
        </Card>
      )}

      <ConfirmDialog
        open={!!disconnecting}
        title={t("connections.disconnectTitle")}
        message={t("connections.disconnectMessage", {
          platform: disconnecting?.platformName ?? "",
          handle: disconnecting?.handle ? ` (@${disconnecting.handle})` : "",
        })}
        confirmLabel={t("connections.disconnect")}
        loading={disconnectMutation.isPending}
        onConfirm={() => disconnecting && disconnectMutation.mutate(disconnecting.id)}
        onCancel={() => setDisconnecting(null)}
      />
    </div>
  );
}
