import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { useQuery } from "@tanstack/react-query";
import { ChevronLeft, ChevronRight, FileText } from "lucide-react";
import { apiFetch } from "@/lib/api";
import { useClients } from "@/providers/ClientProvider";
import type { Article, Post } from "@/types";
import { EmptyState, LoadingState, StatusPill } from "@/components/ui";

function dateKey(d: Date): string {
  return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
}

// A post or an article, placed on the day it is/was meant to go out.
interface CalItem {
  id: string;
  kind: "post" | "article";
  label: string;
  date: Date;
  scheduledAt: string | null;
  status: string;
}

// Monday-first grid covering the given month.
function buildGrid(year: number, month: number): Date[] {
  const first = new Date(year, month, 1);
  const startOffset = (first.getDay() + 6) % 7; // 0=Mon
  const start = new Date(year, month, 1 - startOffset);
  return Array.from({ length: 42 }, (_, i) => {
    const d = new Date(start);
    d.setDate(start.getDate() + i);
    return d;
  });
}

export function CalendarPage() {
  const { t, i18n } = useTranslation();
  const { selectedClientId, selectedClient } = useClients();
  const today = new Date();

  // Weekday headers (Monday-first) and the month label in the active language.
  // 2024-01-01 is a Monday, so offsets 0..6 map to Mon..Sun.
  const weekdayNames = useMemo(() => {
    const fmt = new Intl.DateTimeFormat(i18n.language, { weekday: "short" });
    return Array.from({ length: 7 }, (_, i) => fmt.format(new Date(2024, 0, 1 + i)));
  }, [i18n.language]);
  const [cursor, setCursor] = useState({
    year: today.getFullYear(),
    month: today.getMonth(),
  });

  const postsQuery = useQuery({
    queryKey: ["posts", selectedClientId, "all"],
    queryFn: () => apiFetch<Post[]>(`/clients/${selectedClientId}/posts`),
    enabled: !!selectedClientId,
  });
  const articlesQuery = useQuery({
    queryKey: ["articles", selectedClientId, "all"],
    queryFn: () => apiFetch<Article[]>(`/clients/${selectedClientId}/articles`),
    enabled: !!selectedClientId,
  });

  // One timeline of posts + articles.
  const items = useMemo<CalItem[]>(() => {
    const posts: CalItem[] = (postsQuery.data ?? []).map((p) => ({
      id: p.id,
      kind: "post",
      label: p.text?.trim() || t("calendar.media"),
      date: new Date(p.scheduledAt ?? p.createdAt),
      scheduledAt: p.scheduledAt,
      status: p.status,
    }));
    const arts: CalItem[] = (articlesQuery.data ?? []).map((a) => ({
      id: a.id,
      kind: "article",
      label: a.title,
      date: new Date(a.scheduledAt ?? a.createdAt),
      scheduledAt: a.scheduledAt,
      status: a.status,
    }));
    return [...posts, ...arts];
  }, [postsQuery.data, articlesQuery.data, t]);

  const byDay = useMemo(() => {
    const map = new Map<string, CalItem[]>();
    for (const it of items) {
      const k = dateKey(it.date);
      const arr = map.get(k) ?? [];
      arr.push(it);
      map.set(k, arr);
    }
    return map;
  }, [items]);

  if (!selectedClient) return <EmptyState title={t("calendar.selectClient")} />;

  const grid = buildGrid(cursor.year, cursor.month);
  const move = (delta: number) => {
    const d = new Date(cursor.year, cursor.month + delta, 1);
    setCursor({ year: d.getFullYear(), month: d.getMonth() });
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-text">{t("nav.calendar")}</h1>
          <p className="text-sm text-text-muted">
            {t("calendar.subtitle", { name: selectedClient.name })}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={() => move(-1)}
            className="rounded-md p-1.5 text-text-muted hover:bg-surface-hover"
            aria-label={t("calendar.prevMonth")}
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <span className="min-w-[140px] text-center text-sm font-medium text-text">
            {new Date(cursor.year, cursor.month).toLocaleDateString(i18n.language, { month: "long", year: "numeric" })}
          </span>
          <button
            onClick={() => move(1)}
            className="rounded-md p-1.5 text-text-muted hover:bg-surface-hover"
            aria-label={t("calendar.nextMonth")}
          >
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>
      </div>

      {postsQuery.isLoading || articlesQuery.isLoading ? (
        <LoadingState />
      ) : (
        <div className="overflow-hidden rounded-lg border border-border bg-surface">
          <div className="grid grid-cols-7 border-b border-border bg-bg-subtle">
            {weekdayNames.map((w) => (
              <div
                key={w}
                className="px-2 py-1.5 text-center text-xs font-medium text-text-muted"
              >
                {w}
              </div>
            ))}
          </div>
          <div className="grid grid-cols-7">
            {grid.map((d, i) => {
              const inMonth = d.getMonth() === cursor.month;
              const isToday = dateKey(d) === dateKey(today);
              const dayItems = byDay.get(dateKey(d)) ?? [];
              return (
                <div
                  key={i}
                  className={
                    "min-h-[84px] border-b border-r border-border p-1.5 last:border-r-0 " +
                    (inMonth ? "" : "bg-bg-subtle/50")
                  }
                >
                  <div
                    className={
                      "mb-1 text-right text-xs " +
                      (isToday
                        ? "font-semibold text-primary"
                        : inMonth
                          ? "text-text-muted"
                          : "text-text-subtle")
                    }
                  >
                    {d.getDate()}
                  </div>
                  <div className="space-y-1">
                    {dayItems.slice(0, 3).map((it) => (
                      <div
                        key={it.id}
                        title={it.label}
                        className={
                          "truncate rounded px-1 py-0.5 text-[11px] text-text " +
                          (it.kind === "article"
                            ? "border-s-2 border-primary bg-primary/10"
                            : "bg-bg-subtle")
                        }
                      >
                        {it.label.slice(0, 24)}
                      </div>
                    ))}
                    {dayItems.length > 3 && (
                      <div className="text-[11px] text-text-subtle">
                        +{dayItems.length - 3}
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Próximas agendadas */}
      <div>
        <h2 className="mb-2 text-sm font-medium text-text-muted">{t("calendar.upcoming")}</h2>
        <div className="space-y-2">
          {items
            .filter((it) => it.status === "SCHEDULED")
            .sort((a, b) => a.date.getTime() - b.date.getTime())
            .slice(0, 8)
            .map((it) => (
              <div
                key={it.id}
                className="flex items-center justify-between gap-3 rounded-lg border border-border bg-surface px-3 py-2"
              >
                <div className="flex min-w-0 items-center gap-2">
                  {it.kind === "article" && (
                    <FileText className="h-3.5 w-3.5 shrink-0 text-primary" />
                  )}
                  <div className="min-w-0">
                    <p className="truncate text-sm text-text">{it.label}</p>
                    <p className="text-xs text-text-subtle">
                      {it.scheduledAt
                        ? new Date(it.scheduledAt).toLocaleString(i18n.language)
                        : ""}
                    </p>
                  </div>
                </div>
                <StatusPill status={it.status} />
              </div>
            ))}
          {items.filter((it) => it.status === "SCHEDULED").length === 0 && (
            <p className="text-sm text-text-subtle">{t("calendar.nothingScheduled")}</p>
          )}
        </div>
      </div>
    </div>
  );
}
