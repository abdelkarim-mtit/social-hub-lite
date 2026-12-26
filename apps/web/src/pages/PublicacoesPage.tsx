import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Send, ImagePlus, X, Clock, CalendarClock } from "lucide-react";
import { apiFetch, ApiRequestError } from "@/lib/api";
import { useClients } from "@/providers/ClientProvider";
import { useToast } from "@/providers/ToastProvider";
import type { Connection, Media, Post } from "@/types";
import { AuthImage } from "@/components/AuthImage";
import {
  Button,
  Card,
  EmptyState,
  Input,
  LoadingState,
  StatusPill,
  Textarea,
} from "@/components/ui";

const DEFAULT_MAX = 300;

const FILTERS: { key: string; labelKey: string }[] = [
  { key: "all", labelKey: "posts.filterAll" },
  { key: "scheduled", labelKey: "posts.filterScheduled" },
  { key: "draft", labelKey: "posts.filterDraft" },
  { key: "published", labelKey: "posts.filterPublished" },
  { key: "failed", labelKey: "posts.filterFailed" },
];

function fmtDate(iso: string, locale: string): string {
  return new Date(iso).toLocaleString(locale, {
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function PublicacoesPage() {
  const { t, i18n } = useTranslation();
  const toast = useToast();
  const { selectedClientId, selectedClient } = useClients();
  const queryClient = useQueryClient();
  const [text, setText] = useState("");
  const [selected, setSelected] = useState<string[]>([]);
  const [perNetwork, setPerNetwork] = useState(false);
  const [captions, setCaptions] = useState<Record<string, string>>({});
  const [mediaIds, setMediaIds] = useState<string[]>([]);
  const [showPicker, setShowPicker] = useState(false);
  const [scheduleAt, setScheduleAt] = useState("");
  const [filter, setFilter] = useState("all");
  const [error, setError] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);

  const connectionsQuery = useQuery({
    queryKey: ["connections", selectedClientId],
    queryFn: () => apiFetch<Connection[]>(`/clients/${selectedClientId}/connections`),
    enabled: !!selectedClientId,
  });
  const connections = (connectionsQuery.data ?? []).filter(
    (c) => c.status === "CONNECTED",
  );

  const mediaQuery = useQuery({
    queryKey: ["media", selectedClientId],
    queryFn: () => apiFetch<Media[]>(`/clients/${selectedClientId}/media`),
    enabled: !!selectedClientId,
  });
  const images = (mediaQuery.data ?? []).filter((m) => m.type === "IMAGE");

  const postsQuery = useQuery({
    queryKey: ["posts", selectedClientId, filter],
    queryFn: () =>
      apiFetch<Post[]>(
        `/clients/${selectedClientId}/posts${filter === "all" ? "" : `?status=${filter}`}`,
      ),
    enabled: !!selectedClientId,
    refetchInterval: (query) => {
      const data = query.state.data as Post[] | undefined;
      const pending = data?.some((p) =>
        p.targets.some((t) => t.status === "QUEUED" || t.status === "PROCESSING"),
      );
      return pending ? 1500 : false;
    },
  });

  useEffect(() => {
    setSelected(connections.map((c) => c.id));
    setMediaIds([]);
    setPerNetwork(false);
    setCaptions({});
    setShowPicker(false);
    setScheduleAt("");
    setEditingId(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [connectionsQuery.data, selectedClientId]);

  const invalidatePosts = () =>
    queryClient.invalidateQueries({ queryKey: ["posts", selectedClientId] });

  const resetComposer = () => {
    setText("");
    setMediaIds([]);
    setPerNetwork(false);
    setCaptions({});
    setShowPicker(false);
    setScheduleAt("");
    setEditingId(null);
  };

  // Per-network overrides only when enabled; blank ones fall back to text.
  const buildCaptions = () =>
    perNetwork
      ? selected
          .map((id) => ({ connectionId: id, text: (captions[id] ?? "").trim() }))
          .filter((c) => c.text.length > 0)
      : undefined;

  const publishMutation = useMutation({
    mutationFn: (opts: { draft?: boolean; scheduledAt?: string }) =>
      apiFetch<Post>(`/clients/${selectedClientId}/posts`, {
        method: "POST",
        body: {
          connectionIds: selected,
          text: text.trim(),
          mediaIds,
          captions: buildCaptions(),
          draft: opts.draft ?? false,
          scheduledAt: opts.scheduledAt,
        },
      }),
    onSuccess: async (_data, variables) => {
      resetComposer();
      await invalidatePosts();
      toast.success(
        variables.draft
          ? t("toast.draftSaved")
          : variables.scheduledAt
            ? t("toast.postScheduled")
            : t("toast.postPublished"),
      );
    },
    onError: (err) =>
      setError(err instanceof ApiRequestError ? err.message : t("posts.publishError")),
  });

  // Save edits to an existing draft (stays a draft).
  const updateMutation = useMutation({
    mutationFn: () =>
      apiFetch<Post>(`/clients/${selectedClientId}/posts/${editingId}`, {
        method: "PATCH",
        body: {
          connectionIds: selected,
          text: text.trim(),
          mediaIds,
          captions: buildCaptions(),
          draft: true,
        },
      }),
    onSuccess: async () => {
      resetComposer();
      await invalidatePosts();
      toast.success(t("toast.changesSaved"));
    },
    onError: (err) =>
      setError(err instanceof ApiRequestError ? err.message : t("posts.saveError")),
  });

  // Load a draft back into the composer for editing.
  const startEdit = (p: Post) => {
    setEditingId(p.id);
    setText(p.text ?? "");
    setSelected(p.targets.map((t) => t.connectionId));
    const caps: Record<string, string> = {};
    for (const t of p.targets) if (t.caption) caps[t.connectionId] = t.caption;
    setCaptions(caps);
    setPerNetwork(Object.keys(caps).length > 0);
    setMediaIds(p.media.map((m) => m.id));
    setScheduleAt("");
    setShowPicker(false);
    setError(null);
    // Bring the composer into view (no-op in non-browser environments).
    try {
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch {
      /* jsdom / unsupported — ignore */
    }
  };

  const publishNowMutation = useMutation({
    mutationFn: (postId: string) =>
      apiFetch(`/clients/${selectedClientId}/posts/${postId}/publish`, {
        method: "POST",
      }),
    onSuccess: async () => {
      await invalidatePosts();
      toast.success(t("toast.postPublished"));
    },
    onError: (err) =>
      toast.error(err instanceof ApiRequestError ? err.message : t("toast.actionFailed")),
  });

  const cancelMutation = useMutation({
    mutationFn: (postId: string) =>
      apiFetch(`/clients/${selectedClientId}/posts/${postId}/cancel`, {
        method: "POST",
      }),
    onSuccess: async () => {
      await invalidatePosts();
      toast.success(t("toast.postCancelled"));
    },
    onError: (err) =>
      toast.error(err instanceof ApiRequestError ? err.message : t("toast.actionFailed")),
  });

  if (!selectedClient) return <EmptyState title={t("posts.selectClient")} />;

  const toggle = (id: string) =>
    setSelected((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));
  const toggleMedia = (id: string) =>
    setMediaIds((m) =>
      m.includes(id) ? m.filter((x) => x !== id) : m.length < 4 ? [...m, id] : m,
    );

  // Text limit per network (from platform capabilities). The base text must fit
  // the strictest selected network; each personalized caption fits its own.
  const limitFor = (id: string) =>
    connections.find((c) => c.id === id)?.maxTextLength ?? DEFAULT_MAX;
  const effectiveMax = selected.length
    ? Math.min(...selected.map(limitFor))
    : DEFAULT_MAX;

  // With per-network text, every selected network must have its own caption.
  const allPerNetworkFilled =
    perNetwork &&
    selected.length > 0 &&
    selected.every((id) => (captions[id] ?? "").trim().length > 0);
  const captionsWithinLimit =
    !perNetwork ||
    selected.every((id) => (captions[id] ?? "").length <= limitFor(id));
  const canPublish =
    (text.trim().length > 0 || mediaIds.length > 0 || allPerNetworkFilled) &&
    text.length <= effectiveMax &&
    captionsWithinLimit &&
    selected.length > 0;

  // Networks that would leave images out. Publishing is blocked; drafts are not.
  const mediaBlockers = connections.filter(
    (c) => selected.includes(c.id) && mediaIds.length > c.maxImages,
  );

  const posts = postsQuery.data ?? [];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold text-text">{t("nav.posts")}</h1>
        <p className="text-sm text-text-muted">
          {t("posts.subtitle", { name: selectedClient.name })}
        </p>
      </div>

      {connections.length === 0 ? (
        <EmptyState
          title={t("posts.noNetworks")}
          description={t("posts.noNetworksDesc")}
        />
      ) : (
        <Card className="space-y-4">
          <div className="flex flex-wrap gap-2">
            {connections.map((c) => {
              const on = selected.includes(c.id);
              return (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => toggle(c.id)}
                  className={
                    "rounded-full border px-3 py-1 text-sm transition-colors " +
                    (on
                      ? "border-primary bg-primary/10 text-primary"
                      : "border-border text-text-muted hover:bg-surface-hover")
                  }
                >
                  {c.platformName}
                  {c.handle ? ` · @${c.handle}` : ""}
                </button>
              );
            })}
          </div>

          <div>
            <Textarea
              value={text}
              onChange={(e) => {
                setText(e.target.value);
                setError(null);
              }}
              placeholder={t("posts.placeholder")}
              maxLength={effectiveMax + 50}
            />
            <div className="mt-1 flex items-center justify-between">
              <span
                className={
                  "text-xs " +
                  (text.length > effectiveMax ? "text-danger" : "text-text-subtle")
                }
              >
                {text.length}/{effectiveMax}
              </span>
              {error && <span className="text-xs text-danger">{t(error, { defaultValue: error })}</span>}
            </div>
          </div>

          {/* Personalizar texto por rede */}
          {selected.length > 0 && (
            <div className="space-y-2">
              <label className="flex items-center gap-2 text-sm text-text-muted">
                <input
                  type="checkbox"
                  checked={perNetwork}
                  onChange={(e) => setPerNetwork(e.target.checked)}
                  className="h-4 w-4 rounded border-border accent-primary"
                />
                {t("posts.perNetwork")}
              </label>

              {perNetwork && (
                <div className="space-y-3 rounded-md border border-border bg-surface/50 p-3">
                  {selected.map((id) => {
                    const c = connections.find((x) => x.id === id);
                    if (!c) return null;
                    const value = captions[id] ?? "";
                    const limit = c.maxTextLength ?? DEFAULT_MAX;
                    return (
                      <div key={id}>
                        <label className="text-xs font-medium text-text-subtle">
                          {c.platformName}
                          {c.handle ? ` · @${c.handle}` : ""}
                        </label>
                        <Textarea
                          value={value}
                          onChange={(e) =>
                            setCaptions((m) => ({ ...m, [id]: e.target.value }))
                          }
                          placeholder={
                            text.trim()
                              ? t("posts.perNetworkDefault", { text: text.trim() })
                              : t("posts.perNetworkPlaceholder")
                          }
                          maxLength={limit + 50}
                        />
                        <span
                          className={
                            "text-xs " +
                            (value.length > limit ? "text-danger" : "text-text-subtle")
                          }
                        >
                          {value.length}/{limit}
                        </span>
                      </div>
                    );
                  })}
                  <p className="text-xs text-text-subtle">
                    {t("posts.perNetworkNote")}
                  </p>
                </div>
              )}
            </div>
          )}

          {/* Anexar imagens (até 4) */}
          <div className="space-y-2">
            <div className="flex items-center gap-2">
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => setShowPicker((v) => !v)}
              >
                <ImagePlus className="h-4 w-4" />
                {t("posts.attachImage")}
              </Button>
              {mediaIds.length > 0 && (
                <span className="text-xs text-text-subtle">
                  {t("posts.selectedCount", { n: mediaIds.length })}
                </span>
              )}
            </div>

            {mediaIds.length > 0 && (
              <div className="flex flex-wrap gap-2">
                {mediaIds.map((id) => {
                  const m = images.find((i) => i.id === id);
                  if (!m) return null;
                  return (
                    <div
                      key={id}
                      className="relative h-16 w-16 overflow-hidden rounded-md border border-border"
                    >
                      <AuthImage
                        src={m.url}
                        alt={m.fileName}
                        className="h-full w-full object-cover"
                      />
                      <button
                        type="button"
                        onClick={() => toggleMedia(id)}
                        className="absolute right-0.5 top-0.5 rounded bg-bg/80 p-0.5"
                        aria-label={t("posts.removeImage")}
                      >
                        <X className="h-3 w-3" />
                      </button>
                    </div>
                  );
                })}
              </div>
            )}

            {mediaBlockers.length > 0 && (
              <div
                role="alert"
                className="rounded-md border border-warning/30 bg-warning/10 px-3 py-2 text-xs text-text"
              >
                <ul>
                  {mediaBlockers.map((c) => (
                    <li key={c.id}>
                      {c.maxImages === 0
                        ? t("posts.mediaUnsupported", { network: c.platformName })
                        : t("posts.mediaLimit", {
                            network: c.platformName,
                            max: c.maxImages,
                          })}
                    </li>
                  ))}
                </ul>
                <p className="mt-1 text-text-muted">{t("posts.mediaFix")}</p>
              </div>
            )}

            {showPicker &&
              (images.length === 0 ? (
                <p className="text-xs text-text-muted">
                  {t("posts.noLibraryImages")}
                </p>
              ) : (
                <div className="grid grid-cols-4 gap-2 sm:grid-cols-6">
                  {images.map((m) => {
                    const on = mediaIds.includes(m.id);
                    return (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => toggleMedia(m.id)}
                        className={
                          "relative aspect-square overflow-hidden rounded-md border-2 " +
                          (on ? "border-primary" : "border-transparent")
                        }
                      >
                        <AuthImage
                          src={m.url}
                          alt={m.fileName}
                          className="h-full w-full object-cover"
                        />
                      </button>
                    );
                  })}
                </div>
              ))}
          </div>

          {/* Agendamento + ações */}
          {editingId ? (
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-3">
              <span className="text-sm text-text-muted">{t("posts.editingDraft")}</span>
              <div className="flex gap-2">
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    setError(null);
                    resetComposer();
                  }}
                >
                  {t("posts.cancelEdit")}
                </Button>
                <Button
                  size="sm"
                  disabled={!canPublish}
                  loading={updateMutation.isPending}
                  onClick={() => {
                    setError(null);
                    updateMutation.mutate();
                  }}
                >
                  {t("posts.saveChanges")}
                </Button>
              </div>
            </div>
          ) : (
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-3">
              <label className="flex items-center gap-2 text-sm text-text-muted">
                <CalendarClock className="h-4 w-4" />
                <span className="hidden sm:inline">{t("posts.scheduleLabel")}</span>
                <Input
                  type="datetime-local"
                  value={scheduleAt}
                  onChange={(e) => setScheduleAt(e.target.value)}
                  className="h-8 w-auto"
                />
              </label>
              <div className="flex gap-2">
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={!canPublish}
                  loading={publishMutation.isPending}
                  onClick={() => {
                    setError(null);
                    publishMutation.mutate({ draft: true });
                  }}
                >
                  {t("posts.saveDraft")}
                </Button>
                <Button
                  size="sm"
                  disabled={!canPublish || mediaBlockers.length > 0}
                  loading={publishMutation.isPending}
                  onClick={() => {
                    setError(null);
                    publishMutation.mutate(
                      scheduleAt
                        ? { scheduledAt: new Date(scheduleAt).toISOString() }
                        : {},
                    );
                  }}
                >
                  <Send className="h-4 w-4" />
                  {scheduleAt ? t("posts.schedule") : t("posts.publish")}
                </Button>
              </div>
            </div>
          )}
        </Card>
      )}

      {/* Histórico */}
      <div className="space-y-3">
        <div className="flex flex-wrap gap-1">
          {FILTERS.map((f) => (
            <button
              key={f.key}
              onClick={() => setFilter(f.key)}
              className={
                "rounded-md px-3 py-1 text-sm transition-colors " +
                (filter === f.key
                  ? "bg-surface text-text shadow-sm"
                  : "text-text-muted hover:bg-surface-hover")
              }
            >
              {t(f.labelKey)}
            </button>
          ))}
        </div>

        {postsQuery.isLoading ? (
          <LoadingState />
        ) : posts.length === 0 ? (
          <EmptyState title={t("posts.empty")} />
        ) : (
          <div className="space-y-2">
            {posts.map((p) => (
              <Card key={p.id} className="space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 flex-1 space-y-2">
                    {p.text && (
                      <p className="whitespace-pre-wrap text-sm text-text">{p.text}</p>
                    )}
                    {p.media.length > 0 && (
                      <div className="flex flex-wrap gap-2">
                        {p.media.map((m) => (
                          <div
                            key={m.id}
                            className="h-16 w-16 overflow-hidden rounded-md border border-border"
                          >
                            <AuthImage
                              src={m.url}
                              alt={t("posts.mediaAlt")}
                              className="h-full w-full object-cover"
                            />
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                  <div className="flex shrink-0 flex-col items-end gap-1">
                    <StatusPill status={p.status} />
                    {p.scheduledAt && p.status === "SCHEDULED" && (
                      <span className="flex items-center gap-1 text-xs text-text-subtle">
                        <Clock className="h-3 w-3" />
                        {fmtDate(p.scheduledAt, i18n.language)}
                      </span>
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {p.targets.map((t) => (
                    <span key={t.id} className="flex items-center gap-1.5">
                      <span className="text-xs text-text-subtle">{t.platformName}</span>
                      <StatusPill status={t.status} />
                    </span>
                  ))}
                </div>

                {p.targets.some((t) => t.error) && (
                  <p className="text-xs text-danger">
                    {p.targets.find((t) => t.error)?.error}
                  </p>
                )}

                {(p.status === "DRAFT" || p.status === "SCHEDULED") && (
                  <div className="flex gap-2 border-t border-border pt-2">
                    <Button
                      size="sm"
                      onClick={() => publishNowMutation.mutate(p.id)}
                      loading={publishNowMutation.isPending}
                    >
                      {t("posts.publishNow")}
                    </Button>
                    {p.status === "DRAFT" && (
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => startEdit(p)}
                      >
                        {t("posts.edit")}
                      </Button>
                    )}
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => cancelMutation.mutate(p.id)}
                      loading={cancelMutation.isPending}
                    >
                      {t("posts.cancel")}
                    </Button>
                  </div>
                )}
              </Card>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
