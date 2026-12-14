import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { useQuery } from "@tanstack/react-query";
import {
  Users,
  Share2,
  CalendarClock,
  MessageSquare,
  AlertTriangle,
  FileText,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { apiFetch } from "@/lib/api";
import { useClients } from "@/providers/ClientProvider";
import type { DashboardSummary } from "@/types";
import { Card, LoadingState, ErrorState } from "@/components/ui";

function StatCard({
  icon: Icon,
  label,
  value,
  to,
  danger,
}: {
  icon: LucideIcon;
  label: string;
  value: string | number;
  to?: string;
  danger?: boolean;
}) {
  const inner = (
    <Card
      className={
        "flex items-start gap-3 transition-colors " +
        (to ? "hover:bg-surface-hover" : "")
      }
    >
      <div
        className={
          "rounded-md p-2 " +
          (danger ? "bg-danger/15 text-danger" : "bg-bg-subtle text-text-muted")
        }
      >
        <Icon className="h-5 w-5" />
      </div>
      <div className="min-w-0">
        <p className="text-sm text-text-muted">{label}</p>
        <p className="mt-0.5 text-2xl font-semibold text-text">{value}</p>
      </div>
    </Card>
  );
  return to ? <Link to={to}>{inner}</Link> : inner;
}

export function DashboardPage() {
  const { t } = useTranslation();
  const { selectedClient } = useClients();
  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ["dashboard"],
    queryFn: () => apiFetch<DashboardSummary>("/dashboard"),
    refetchInterval: 30000,
  });

  if (isLoading) return <LoadingState />;
  if (isError || !data)
    return <ErrorState message={t("dashboard.loadError")} onRetry={refetch} />;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold text-text">{t("nav.dashboard")}</h1>
        <p className="text-sm text-text-muted">
          {selectedClient
            ? t("dashboard.workingOn", { name: selectedClient.name })
            : t("dashboard.workspaceSummary")}
        </p>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard icon={Users} label={t("nav.clients")} value={data.clients} to="/clientes" />
        <StatCard
          icon={Share2}
          label={t("dashboard.connectedNetworks")}
          value={data.connections}
          to="/conexoes"
        />
        <StatCard
          icon={CalendarClock}
          label={t("dashboard.scheduled")}
          value={data.scheduledPosts}
          to="/calendario"
        />
        <StatCard
          icon={MessageSquare}
          label={t("dashboard.pendingMessages")}
          value={data.pendingMessages}
          to="/mensagens"
        />
        <StatCard
          icon={FileText}
          label={t("dashboard.scheduledArticles")}
          value={data.scheduledArticles}
          to="/artigos"
        />
        <StatCard
          icon={FileText}
          label={t("dashboard.publishedArticles")}
          value={data.publishedArticles}
          to="/artigos"
        />
      </div>

      {data.failedPosts > 0 && (
        <StatCard
          icon={AlertTriangle}
          label={t("dashboard.failedPosts")}
          value={data.failedPosts}
          to="/publicacoes"
          danger
        />
      )}

      <Card>
        <h2 className="mb-1 font-medium text-text">{t("dashboard.nextSteps")}</h2>
        <p className="text-sm text-text-muted">{t("dashboard.nextStepsBody")}</p>
      </Card>
    </div>
  );
}
