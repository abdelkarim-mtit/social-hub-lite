import { useState } from "react";
import { useTranslation } from "react-i18next";
import type { TFunction } from "i18next";
import { useNavigate } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Bell } from "lucide-react";
import { apiFetch } from "@/lib/api";
import type { AppNotification, NotificationsResponse } from "@/types";
import { Button } from "@/components/ui";

function describe(n: AppNotification, t: TFunction): string {
  switch (n.type) {
    case "post.failed": {
      const platform = (n.payload?.platform as string) ?? t("notifications.someNetwork");
      return t("notifications.postFailed", { platform });
    }
    case "message.new": {
      const count = (n.payload?.count as number) ?? 1;
      return t("notifications.newMessages", { count });
    }
    case "connection.reauth": {
      const platform = (n.payload?.platform as string) ?? t("notifications.someNetwork");
      return t("notifications.reauth", { platform });
    }
    default:
      return n.type;
  }
}

function linkFor(n: AppNotification): string | null {
  if (n.type === "message.new") return "/mensagens";
  if (n.type === "post.failed") return "/publicacoes";
  if (n.type === "connection.reauth") return "/conexoes";
  return null;
}

function timeAgo(iso: string, t: TFunction): string {
  const diff = Date.now() - new Date(iso).getTime();
  const min = Math.round(diff / 60000);
  if (min < 1) return t("notifications.now");
  if (min < 60) return `${min}min`;
  const h = Math.round(min / 60);
  if (h < 24) return `${h}h`;
  return `${Math.round(h / 24)}d`;
}

export function NotificationsBell() {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const queryClient = useQueryClient();
  const navigate = useNavigate();

  const { data } = useQuery({
    queryKey: ["notifications"],
    queryFn: () => apiFetch<NotificationsResponse>("/notifications"),
    refetchInterval: 30000,
  });

  const invalidate = () =>
    queryClient.invalidateQueries({ queryKey: ["notifications"] });

  const readOne = useMutation({
    mutationFn: (id: string) =>
      apiFetch(`/notifications/${id}/read`, { method: "POST" }),
    onSuccess: invalidate,
  });
  const readAll = useMutation({
    mutationFn: () => apiFetch("/notifications/read-all", { method: "POST" }),
    onSuccess: invalidate,
  });

  const unread = data?.unread ?? 0;
  const items = data?.items ?? [];

  return (
    <div className="relative">
      <button
        onClick={() => setOpen((v) => !v)}
        className="relative flex h-9 w-9 items-center justify-center rounded-md text-text-muted hover:bg-surface-hover hover:text-text"
        aria-label={t("notifications.title")}
      >
        <Bell className="h-4 w-4" />
        {unread > 0 && (
          <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-danger px-1 text-[10px] font-medium text-white">
            {unread > 9 ? "9+" : unread}
          </span>
        )}
      </button>

      {open && (
        <>
          <div className="fixed inset-0 z-10" onClick={() => setOpen(false)} />
          <div className="absolute right-0 top-11 z-20 w-80 rounded-lg border border-border bg-surface shadow-lg">
            <div className="flex items-center justify-between border-b border-border px-3 py-2">
              <span className="text-sm font-medium text-text">{t("notifications.title")}</span>
              {unread > 0 && (
                <Button
                  variant="ghost"
                  size="sm"
                  className="h-6 px-1 text-xs"
                  onClick={() => readAll.mutate()}
                >
                  {t("notifications.markAll")}
                </Button>
              )}
            </div>
            <div className="max-h-80 overflow-y-auto">
              {items.length === 0 ? (
                <p className="px-3 py-6 text-center text-sm text-text-subtle">
                  {t("notifications.empty")}
                </p>
              ) : (
                items.map((n) => (
                  <button
                    key={n.id}
                    onClick={() => {
                      if (!n.readAt) readOne.mutate(n.id);
                      const to = linkFor(n);
                      if (to) {
                        setOpen(false);
                        navigate(to);
                      }
                    }}
                    className={
                      "flex w-full items-start gap-2 border-b border-border px-3 py-2.5 text-left last:border-b-0 hover:bg-surface-hover " +
                      (n.readAt ? "" : "bg-primary/5")
                    }
                  >
                    {!n.readAt && (
                      <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-primary" />
                    )}
                    <div className="min-w-0 flex-1">
                      <p className="text-sm text-text">{describe(n, t)}</p>
                      <p className="text-xs text-text-subtle">{timeAgo(n.createdAt, t)}</p>
                    </div>
                  </button>
                ))
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
