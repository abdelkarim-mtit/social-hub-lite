import { useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useMessagingSocket } from "@/hooks/useMessagingSocket";
import {
  RefreshCw,
  Send,
  ArrowLeft,
  MessageSquare,
  CheckCircle2,
  RotateCcw,
  Zap,
  Plus,
  X,
} from "lucide-react";
import { apiFetch, ApiRequestError } from "@/lib/api";
import { useClients } from "@/providers/ClientProvider";
import { useToast } from "@/providers/ToastProvider";
import type { Conversation, Message, QuickReply, SyncResult } from "@/types";
import {
  Badge,
  Button,
  EmptyState,
  Input,
  LoadingState,
} from "@/components/ui";

const STATUS_FILTERS: { key: string; labelKey: string }[] = [
  { key: "all", labelKey: "messages.filterAll" },
  { key: "OPEN", labelKey: "messages.filterOpen" },
  { key: "RESOLVED", labelKey: "messages.filterResolved" },
];

function fmtTime(iso: string | null): string {
  if (!iso) return "";
  return new Date(iso).toLocaleString("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function MensagensPage() {
  const { t } = useTranslation();
  const toast = useToast();
  const { selectedClientId, selectedClient } = useClients();
  const queryClient = useQueryClient();
  const [selectedConvId, setSelectedConvId] = useState<string | null>(null);
  const [reply, setReply] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [showQuick, setShowQuick] = useState(false);
  const [syncError, setSyncError] = useState<string[] | null>(null);
  const [replyError, setReplyError] = useState<string | null>(null);

  const conversationsQuery = useQuery({
    queryKey: ["conversations", selectedClientId, statusFilter],
    queryFn: () =>
      apiFetch<Conversation[]>(
        `/clients/${selectedClientId}/conversations${statusFilter === "all" ? "" : `?status=${statusFilter}`}`,
      ),
    enabled: !!selectedClientId,
    refetchInterval: 20000, // fallback if the socket is unavailable
  });

  // Real-time: refresh the inbox when the server pushes an update.
  const onRealtimeUpdate = useCallback(() => {
    queryClient.invalidateQueries({ queryKey: ["conversations", selectedClientId] });
    queryClient.invalidateQueries({ queryKey: ["messages", selectedClientId] });
  }, [queryClient, selectedClientId]);
  useMessagingSocket(selectedClientId, onRealtimeUpdate);

  const quickRepliesQuery = useQuery({
    queryKey: ["quickReplies", selectedClientId],
    queryFn: () =>
      apiFetch<QuickReply[]>(`/clients/${selectedClientId}/quick-replies`),
    enabled: !!selectedClientId,
  });

  const messagesQuery = useQuery({
    queryKey: ["messages", selectedClientId, selectedConvId],
    queryFn: () =>
      apiFetch<Message[]>(
        `/clients/${selectedClientId}/conversations/${selectedConvId}/messages`,
      ),
    enabled: !!selectedClientId && !!selectedConvId,
  });

  useEffect(() => {
    setSelectedConvId(null);
  }, [selectedClientId]);

  const syncMutation = useMutation({
    mutationFn: () =>
      apiFetch<SyncResult>(`/clients/${selectedClientId}/conversations/sync`, {
        method: "POST",
      }),
    onSuccess: async (res) => {
      setSyncError(res.errors.length ? res.errors : null);
      await queryClient.invalidateQueries({
        queryKey: ["conversations", selectedClientId],
      });
      if (!res.errors.length) toast.success(t("toast.synced"));
    },
    onError: (err) =>
      setSyncError([
        err instanceof ApiRequestError ? err.message : t("messages.syncError"),
      ]),
  });

  const replyMutation = useMutation({
    mutationFn: (text: string) =>
      apiFetch<Message>(
        `/clients/${selectedClientId}/conversations/${selectedConvId}/messages`,
        { method: "POST", body: { text } },
      ),
    onSuccess: async () => {
      setReply("");
      await queryClient.invalidateQueries({
        queryKey: ["messages", selectedClientId, selectedConvId],
      });
      await queryClient.invalidateQueries({
        queryKey: ["conversations", selectedClientId],
      });
      toast.success(t("toast.replySent"));
    },
    onError: (err) =>
      setReplyError(err instanceof ApiRequestError ? err.message : t("messages.sendError")),
  });

  const setStatusMutation = useMutation({
    mutationFn: ({ id, status }: { id: string; status: string }) =>
      apiFetch(`/clients/${selectedClientId}/conversations/${id}/status`, {
        method: "POST",
        body: { status },
      }),
    onSuccess: (_data, variables) => {
      queryClient.invalidateQueries({
        queryKey: ["conversations", selectedClientId],
      });
      toast.success(
        variables.status === "RESOLVED"
          ? t("toast.conversationResolved")
          : t("toast.conversationReopened"),
      );
    },
    onError: (err) =>
      toast.error(err instanceof ApiRequestError ? err.message : t("toast.actionFailed")),
  });

  const createQuickReplyMutation = useMutation({
    mutationFn: (body: string) =>
      apiFetch<QuickReply>(`/clients/${selectedClientId}/quick-replies`, {
        method: "POST",
        body: { title: body.slice(0, 40), body },
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: ["quickReplies", selectedClientId],
      });
      toast.success(t("toast.quickReplySaved"));
    },
  });

  const deleteQuickReplyMutation = useMutation({
    mutationFn: (id: string) =>
      apiFetch(`/clients/${selectedClientId}/quick-replies/${id}`, {
        method: "DELETE",
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: ["quickReplies", selectedClientId],
      });
      toast.success(t("toast.quickReplyDeleted"));
    },
  });

  if (!selectedClient) return <EmptyState title={t("messages.selectClient")} />;

  const conversations = conversationsQuery.data ?? [];
  const selectedConv = conversations.find((c) => c.id === selectedConvId) ?? null;

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-text">{t("nav.messages")}</h1>
          <p className="text-sm text-text-muted">{t("messages.subtitle", { name: selectedClient.name })}</p>
        </div>
        <Button
          size="sm"
          variant="secondary"
          onClick={() => syncMutation.mutate()}
          loading={syncMutation.isPending}
        >
          <RefreshCw className="h-4 w-4" />
          {t("messages.sync")}
        </Button>
      </div>

      {syncError && (
        <div className="rounded-md border border-warning/30 bg-warning/10 px-3 py-2 text-xs text-warning">
          {syncError.map((e, i) => (
            <p key={i}>{e}</p>
          ))}
        </div>
      )}

      <div className="flex gap-1">
        {STATUS_FILTERS.map((f) => (
          <button
            key={f.key}
            onClick={() => setStatusFilter(f.key)}
            className={
              "rounded-md px-3 py-1 text-sm transition-colors " +
              (statusFilter === f.key
                ? "bg-surface text-text shadow-sm"
                : "text-text-muted hover:bg-surface-hover")
            }
          >
            {t(f.labelKey)}
          </button>
        ))}
      </div>

      <div className="grid gap-3 md:grid-cols-[320px_1fr]">
        {/* Lista de conversas */}
        <div
          className={
            "rounded-lg border border-border bg-surface " +
            (selectedConv ? "hidden md:block" : "block")
          }
        >
          {conversationsQuery.isLoading ? (
            <LoadingState />
          ) : conversations.length === 0 ? (
            <EmptyState
              title={t("messages.noneTitle")}
              description={t("messages.noneDesc")}
            />
          ) : (
            <ul className="divide-y divide-border">
              {conversations.map((c) => (
                <li key={c.id}>
                  <button
                    onClick={() => setSelectedConvId(c.id)}
                    className={
                      "flex w-full items-center gap-3 px-3 py-3 text-left transition-colors hover:bg-surface-hover " +
                      (c.id === selectedConvId ? "bg-surface-hover" : "")
                    }
                  >
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-bg-subtle text-text-muted">
                      {(c.contactName ?? c.contactHandle ?? "?")[0]?.toUpperCase()}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate text-sm font-medium text-text">
                          {c.contactName ?? c.contactHandle ?? t("messages.contact")}
                        </span>
                        <span className="shrink-0 text-xs text-text-subtle">
                          {fmtTime(c.lastMessageAt)}
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <span className="text-xs text-text-subtle">{c.platformName}</span>
                        {c.unreadCount > 0 && (
                          <Badge className="bg-primary/15 text-primary">
                            {c.unreadCount}
                          </Badge>
                        )}
                      </div>
                    </div>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        {/* Thread */}
        <div
          className={
            "flex min-h-[400px] flex-col rounded-lg border border-border bg-surface " +
            (selectedConv ? "flex" : "hidden md:flex")
          }
        >
          {!selectedConv ? (
            <div className="flex flex-1 items-center justify-center text-text-subtle">
              <div className="flex flex-col items-center gap-2">
                <MessageSquare className="h-6 w-6" />
                <span className="text-sm">{t("messages.selectConversation")}</span>
              </div>
            </div>
          ) : (
            <>
              <div className="flex items-center gap-2 border-b border-border px-3 py-2">
                <button
                  className="md:hidden"
                  onClick={() => setSelectedConvId(null)}
                  aria-label={t("messages.back")}
                >
                  <ArrowLeft className="h-4 w-4 text-text-muted" />
                </button>
                <span className="font-medium text-text">
                  {selectedConv.contactName ?? selectedConv.contactHandle}
                </span>
                <span className="text-xs text-text-subtle">
                  · {selectedConv.platformName}
                </span>
                <div className="ml-auto">
                  <Button
                    size="sm"
                    variant="ghost"
                    loading={setStatusMutation.isPending}
                    onClick={() =>
                      setStatusMutation.mutate({
                        id: selectedConv.id,
                        status:
                          selectedConv.status === "RESOLVED" ? "OPEN" : "RESOLVED",
                      })
                    }
                  >
                    {selectedConv.status === "RESOLVED" ? (
                      <>
                        <RotateCcw className="h-4 w-4" />
                        {t("messages.reopen")}
                      </>
                    ) : (
                      <>
                        <CheckCircle2 className="h-4 w-4" />
                        {t("messages.resolve")}
                      </>
                    )}
                  </Button>
                </div>
              </div>

              <div className="flex-1 space-y-2 overflow-y-auto p-3">
                {messagesQuery.isLoading ? (
                  <LoadingState />
                ) : (
                  (messagesQuery.data ?? []).map((m) => (
                    <div
                      key={m.id}
                      className={
                        "flex " +
                        (m.direction === "OUTBOUND" ? "justify-end" : "justify-start")
                      }
                    >
                      <div
                        className={
                          "max-w-[75%] rounded-lg px-3 py-2 text-sm " +
                          (m.direction === "OUTBOUND"
                            ? "bg-primary text-primary-foreground"
                            : "bg-bg-subtle text-text")
                        }
                      >
                        <p className="whitespace-pre-wrap">{m.body}</p>
                        <p
                          className={
                            "mt-1 text-[10px] " +
                            (m.direction === "OUTBOUND"
                              ? "text-primary-foreground/70"
                              : "text-text-subtle")
                          }
                        >
                          {fmtTime(m.sentAt)}
                        </p>
                      </div>
                    </div>
                  ))
                )}
              </div>

              <div className="border-t border-border p-2">
                {replyError && (
                  <p className="mb-1 px-1 text-xs text-danger">{replyError}</p>
                )}

                <div className="mb-2 px-1">
                  <button
                    type="button"
                    onClick={() => setShowQuick((v) => !v)}
                    className="flex items-center gap-1 text-xs text-text-muted hover:text-text"
                  >
                    <Zap className="h-3.5 w-3.5" />
                    {t("messages.quickReplies")}
                  </button>
                  {showQuick && (
                    <div className="mt-1 flex flex-wrap gap-1">
                      {(quickRepliesQuery.data ?? []).map((q) => (
                        <span
                          key={q.id}
                          className="flex items-center rounded-full border border-border text-xs text-text-muted"
                        >
                          <button
                            type="button"
                            title={q.body}
                            onClick={() => {
                              setReply(q.body);
                              setShowQuick(false);
                            }}
                            className="rounded-l-full py-0.5 pl-2 pr-1 hover:bg-surface-hover"
                          >
                            {q.title}
                          </button>
                          <button
                            type="button"
                            title={t("messages.removeQuickReply")}
                            aria-label={t("messages.remove", { name: q.title })}
                            onClick={() => deleteQuickReplyMutation.mutate(q.id)}
                            className="rounded-r-full py-0.5 pl-0.5 pr-1.5 text-text-subtle hover:bg-surface-hover hover:text-danger"
                          >
                            <X className="h-3 w-3" />
                          </button>
                        </span>
                      ))}
                      {reply.trim() && (
                        <button
                          type="button"
                          onClick={() => createQuickReplyMutation.mutate(reply.trim())}
                          className="flex items-center gap-1 rounded-full border border-dashed border-border px-2 py-0.5 text-xs text-text-subtle hover:bg-surface-hover"
                        >
                          <Plus className="h-3 w-3" />
                          {t("messages.saveCurrent")}
                        </button>
                      )}
                      {(quickRepliesQuery.data ?? []).length === 0 && !reply.trim() && (
                        <span className="text-xs text-text-subtle">
                          {t("messages.noQuickReplies")}
                        </span>
                      )}
                    </div>
                  )}
                </div>

                <form
                  className="flex gap-2"
                  onSubmit={(e) => {
                    e.preventDefault();
                    setReplyError(null);
                    if (reply.trim()) replyMutation.mutate(reply.trim());
                  }}
                >
                  <Input
                    value={reply}
                    onChange={(e) => setReply(e.target.value)}
                    placeholder={t("messages.replyPlaceholder")}
                  />
                  <Button
                    type="submit"
                    size="sm"
                    disabled={!reply.trim()}
                    loading={replyMutation.isPending}
                  >
                    <Send className="h-4 w-4" />
                  </Button>
                </form>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
