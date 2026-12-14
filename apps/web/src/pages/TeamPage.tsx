import { useTranslation } from "react-i18next";
import { useQuery } from "@tanstack/react-query";
import { apiFetch } from "@/lib/api";
import { useAuth } from "@/providers/AuthProvider";
import type { WorkspaceMember } from "@/types";
import {
  Badge,
  Card,
  EmptyState,
  ErrorState,
  LoadingState,
} from "@/components/ui";

export function TeamPage() {
  const { t } = useTranslation();
  const { isAdmin } = useAuth();
  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ["workspace", "members"],
    queryFn: () => apiFetch<WorkspaceMember[]>("/workspace/members"),
    enabled: isAdmin,
  });

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-semibold text-text">{t("nav.team")}</h1>
        <p className="text-sm text-text-muted">{t("team.subtitle")}</p>
      </div>

      {!isAdmin ? (
        <EmptyState
          title={t("team.noPermTitle")}
          description={t("team.noPermDesc")}
        />
      ) : isLoading ? (
        <LoadingState />
      ) : isError ? (
        <ErrorState message={t("team.loadError")} onRetry={refetch} />
      ) : (
        <Card className="divide-y divide-border p-0">
          {(data ?? []).map((m) => (
            <div key={m.userId} className="flex items-center justify-between p-4">
              <div className="flex items-center gap-3">
                <Badge className="h-8 w-8 justify-center rounded-full p-0 text-sm">
                  {m.name[0]?.toUpperCase() ?? "?"}
                </Badge>
                <div>
                  <p className="font-medium text-text">{m.name}</p>
                  <p className="text-xs text-text-subtle">{m.email}</p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                {!m.isActive && (
                  <span className="text-xs text-text-subtle">{t("team.inactive")}</span>
                )}
                <Badge>{m.role}</Badge>
              </div>
            </div>
          ))}
        </Card>
      )}
    </div>
  );
}
