import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { marked } from "marked";
import { Send, CalendarClock, Eye, Pencil, ImagePlus, X } from "lucide-react";
import { apiFetch, ApiRequestError } from "@/lib/api";
import { useClients } from "@/providers/ClientProvider";
import { useToast } from "@/providers/ToastProvider";
import type { Article, Connection, Media } from "@/types";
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

// Platform keys that publish long-form articles (not short social posts).
const ARTICLE_PLATFORMS = ["dev_to", "hashnode"];

marked.setOptions({ breaks: true, gfm: true });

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

export function ArtigosPage() {
  const { t, i18n } = useTranslation();
  const toast = useToast();
  const { selectedClientId, selectedClient } = useClients();
  const queryClient = useQueryClient();

  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [tagsInput, setTagsInput] = useState("");
  const [canonical, setCanonical] = useState("");
  const [coverId, setCoverId] = useState<string | null>(null);
  const [selected, setSelected] = useState<string[]>([]);
  const [scheduleAt, setScheduleAt] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [showPreview, setShowPreview] = useState(false);
  const [showCover, setShowCover] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState("all");

  const connectionsQuery = useQuery({
    queryKey: ["connections", selectedClientId],
    queryFn: () => apiFetch<Connection[]>(`/clients/${selectedClientId}/connections`),
    enabled: !!selectedClientId,
  });
  const connections = useMemo(
    () =>
      (connectionsQuery.data ?? []).filter((c) =>
        ARTICLE_PLATFORMS.includes(c.platformKey),
      ),
    [connectionsQuery.data],
  );

  const imagesQuery = useQuery({
    queryKey: ["media", selectedClientId],
    queryFn: () => apiFetch<Media[]>(`/clients/${selectedClientId}/media`),
    enabled: !!selectedClientId,
  });
  const images = (imagesQuery.data ?? []).filter((m) => m.type === "IMAGE");

  const articlesQuery = useQuery({
    queryKey: ["articles", selectedClientId, filter],
    queryFn: () =>
      apiFetch<Article[]>(
        `/clients/${selectedClientId}/articles${filter !== "all" ? `?status=${filter}` : ""}`,
      ),
    enabled: !!selectedClientId,
  });

  const invalidate = () =>
    queryClient.invalidateQueries({ queryKey: ["articles", selectedClientId] });

  const resetComposer = () => {
    setTitle("");
    setBody("");
    setTagsInput("");
    setCanonical("");
    setCoverId(null);
    setSelected([]);
    setScheduleAt("");
    setEditingId(null);
    setShowPreview(false);
    setShowCover(false);
  };

  const tags = useMemo(
    () =>
      tagsInput
        .split(",")
        .map((x) => x.trim())
        .filter(Boolean)
        .slice(0, 4),
    [tagsInput],
  );
  const previewHtml = useMemo(() => marked.parse(body || "") as string, [body]);

  const buildBody = (opts: { draft?: boolean; scheduledAt?: string } = {}) => ({
    connectionIds: selected,
    title: title.trim(),
    bodyMarkdown: body.trim(),
    tags,
    canonicalUrl: canonical.trim() || undefined,
    coverMediaId: coverId ?? undefined,
    draft: opts.draft ?? false,
    scheduledAt: opts.scheduledAt,
  });

  const publishMutation = useMutation({
    mutationFn: (opts: { draft?: boolean; scheduledAt?: string }) =>
      apiFetch<Article>(`/clients/${selectedClientId}/articles`, {
        method: "POST",
        body: buildBody(opts),
      }),
    onSuccess: async (_data, variables) => {
      resetComposer();
      await invalidate();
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

  const updateMutation = useMutation({
    mutationFn: () =>
      apiFetch<Article>(`/clients/${selectedClientId}/articles/${editingId}`, {
        method: "PATCH",
        body: buildBody({ draft: true }),
      }),
    onSuccess: async () => {
      resetComposer();
      await invalidate();
      toast.success(t("toast.changesSaved"));
    },
    onError: (err) =>
      setError(err instanceof ApiRequestError ? err.message : t("posts.saveError")),
  });

  const publishNowMutation = useMutation({
    mutationFn: (id: string) =>
      apiFetch(`/clients/${selectedClientId}/articles/${id}/publish`, { method: "POST" }),
    onSuccess: async () => {
      await invalidate();
      toast.success(t("toast.postPublished"));
    },
    onError: (err) =>
      toast.error(err instanceof ApiRequestError ? err.message : t("toast.actionFailed")),
  });

  const cancelMutation = useMutation({
    mutationFn: (id: string) =>
      apiFetch(`/clients/${selectedClientId}/articles/${id}/cancel`, { method: "POST" }),
    onSuccess: async () => {
      await invalidate();
      toast.success(t("toast.postCancelled"));
    },
    onError: (err) =>
      toast.error(err instanceof ApiRequestError ? err.message : t("toast.actionFailed")),
  });

  const startEdit = (a: Article) => {
    setEditingId(a.id);
    setTitle(a.title);
    setBody(a.bodyMarkdown);
    setTagsInput(a.tags.join(", "));
    setCanonical(a.canonicalUrl ?? "");
    setCoverId(a.cover?.id ?? null);
    setSelected(a.targets.map((tg) => tg.connectionId));
    setScheduleAt("");
    setError(null);
    try {
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch {
      /* jsdom — ignore */
    }
  };

  useEffect(() => resetComposer(), [selectedClientId]);

  if (!selectedClient) return <EmptyState title={t("articles.selectClient")} />;

  const toggle = (id: string) =>
    setSelected((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));

  const canPublish =
    title.trim().length > 0 && body.trim().length > 0 && selected.length > 0;

  const articles = articlesQuery.data ?? [];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold text-text">{t("nav.articles")}</h1>
        <p className="text-sm text-text-muted">
          {t("articles.subtitle", { name: selectedClient.name })}
        </p>
      </div>

      {connections.length === 0 ? (
        <EmptyState
          title={t("articles.noPlatforms")}
          description={t("articles.noPlatformsDesc")}
        />
      ) : (
        <Card className="space-y-4">
          {/* Dev connections */}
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

          <Input
            value={title}
            onChange={(e) => {
              setTitle(e.target.value);
              setError(null);
            }}
            placeholder={t("articles.titlePlaceholder")}
          />

          {/* Markdown editor + preview toggle */}
          <div>
            <div className="mb-1 flex items-center justify-end">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => setShowPreview((v) => !v)}
              >
                {showPreview ? <Pencil className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                {showPreview ? t("articles.edit") : t("articles.preview")}
              </Button>
            </div>
            {showPreview ? (
              <div
                className="prose-article min-h-[220px] rounded-md border border-border bg-surface p-3 text-sm text-text"
                // Content authored by the trusted internal user.
                dangerouslySetInnerHTML={{ __html: previewHtml }}
              />
            ) : (
              <Textarea
                value={body}
                onChange={(e) => {
                  setBody(e.target.value);
                  setError(null);
                }}
                placeholder={t("articles.bodyPlaceholder")}
                className="min-h-[220px] font-mono text-xs"
              />
            )}
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <div className="flex items-center justify-between">
                <label className="text-xs font-medium text-text-subtle">
                  {t("articles.tags")}
                </label>
                <span
                  className={
                    "text-xs " + (tags.length >= 4 ? "text-warning" : "text-text-subtle")
                  }
                >
                  {tags.length}/4
                </span>
              </div>
              <Input
                value={tagsInput}
                onChange={(e) => setTagsInput(e.target.value)}
                placeholder={t("articles.tagsPlaceholder")}
              />
              {tags.length > 0 && (
                <div className="mt-1 flex flex-wrap gap-1">
                  {tags.map((tag) => (
                    <span
                      key={tag}
                      className="rounded-full bg-bg-subtle px-2 py-0.5 text-xs text-text-muted"
                    >
                      #{tag}
                    </span>
                  ))}
                </div>
              )}
            </div>
            <div>
              <label className="text-xs font-medium text-text-subtle">
                {t("articles.canonical")}
              </label>
              <Input
                value={canonical}
                onChange={(e) => setCanonical(e.target.value)}
                placeholder="https://mysite.com/post"
              />
            </div>
          </div>

          {/* Cover image (optional) */}
          <div className="space-y-2">
            <div className="flex items-center gap-2">
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => setShowCover((v) => !v)}
              >
                <ImagePlus className="h-4 w-4" />
                {t("articles.cover")}
              </Button>
              {coverId && (
                <span className="flex items-center gap-1 text-xs text-text-subtle">
                  {t("articles.coverSet")}
                  <button
                    type="button"
                    onClick={() => setCoverId(null)}
                    aria-label={t("articles.removeCover")}
                    className="rounded hover:text-danger"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </span>
              )}
            </div>
            {showCover &&
              (images.length === 0 ? (
                <p className="text-xs text-text-muted">{t("articles.noImages")}</p>
              ) : (
                <div className="grid grid-cols-4 gap-2 sm:grid-cols-6">
                  {images.map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => {
                        setCoverId(m.id);
                        setShowCover(false);
                      }}
                      className={
                        "relative aspect-square overflow-hidden rounded-md border-2 " +
                        (coverId === m.id ? "border-primary" : "border-transparent")
                      }
                    >
                      <AuthImage
                        src={m.url}
                        alt={m.fileName}
                        className="h-full w-full object-cover"
                      />
                    </button>
                  ))}
                </div>
              ))}
          </div>

          {error && <p className="text-xs text-danger">{error}</p>}

          {/* Schedule + actions */}
          {editingId ? (
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-3">
              <span className="text-sm text-text-muted">{t("articles.editingDraft")}</span>
              <div className="flex gap-2">
                <Button variant="ghost" size="sm" onClick={resetComposer}>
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
                  disabled={!canPublish}
                  loading={publishMutation.isPending}
                  onClick={() => {
                    setError(null);
                    publishMutation.mutate(
                      scheduleAt ? { scheduledAt: new Date(scheduleAt).toISOString() } : {},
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

      {/* History */}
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

        {articlesQuery.isLoading ? (
          <LoadingState />
        ) : articles.length === 0 ? (
          <EmptyState title={t("posts.empty")} />
        ) : (
          <div className="space-y-2">
            {articles.map((a) => (
              <Card key={a.id} className="space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-medium text-text">{a.title}</p>
                    {a.tags.length > 0 && (
                      <p className="mt-0.5 truncate text-xs text-text-subtle">
                        {a.tags.map((tag) => `#${tag}`).join(" ")}
                      </p>
                    )}
                  </div>
                  <StatusPill status={a.status} />
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {a.targets.map((tg) => (
                    <span key={tg.id} className="flex items-center gap-1.5">
                      <span className="text-xs text-text-subtle">{tg.platformName}</span>
                      <StatusPill status={tg.status} />
                      {tg.externalUrl && (
                        <a
                          href={tg.externalUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="text-xs text-primary hover:underline"
                        >
                          {t("articles.view")}
                        </a>
                      )}
                    </span>
                  ))}
                </div>

                {a.targets.some((tg) => tg.error) && (
                  <p className="text-xs text-danger">
                    {a.targets.find((tg) => tg.error)?.error}
                  </p>
                )}

                <div className="flex items-center gap-3 text-xs text-text-subtle">
                  <span>{fmtDate(a.createdAt, i18n.language)}</span>
                </div>

                {(a.status === "DRAFT" || a.status === "SCHEDULED") && (
                  <div className="flex gap-2 border-t border-border pt-2">
                    <Button
                      size="sm"
                      onClick={() => publishNowMutation.mutate(a.id)}
                      loading={publishNowMutation.isPending}
                    >
                      {t("posts.publishNow")}
                    </Button>
                    {a.status === "DRAFT" && (
                      <Button size="sm" variant="secondary" onClick={() => startEdit(a)}>
                        {t("posts.edit")}
                      </Button>
                    )}
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => cancelMutation.mutate(a.id)}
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
