import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Upload, Trash2, Film } from "lucide-react";
import { apiFetch, ApiRequestError, uploadFile } from "@/lib/api";
import { useAuth } from "@/providers/AuthProvider";
import { useClients } from "@/providers/ClientProvider";
import { useToast } from "@/providers/ToastProvider";
import type { Media } from "@/types";
import { AuthImage } from "@/components/AuthImage";
import { Button, EmptyState, ErrorState, LoadingState } from "@/components/ui";

function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function MediaPage() {
  const { t } = useTranslation();
  const toast = useToast();
  const { isAdmin, role } = useAuth();
  const { selectedClientId, selectedClient } = useClients();
  const queryClient = useQueryClient();
  const fileInput = useRef<HTMLInputElement>(null);
  const [error, setError] = useState<string | null>(null);

  const canUpload = isAdmin || role === "EDITOR";

  const mediaQuery = useQuery({
    queryKey: ["media", selectedClientId],
    queryFn: () => apiFetch<Media[]>(`/clients/${selectedClientId}/media`),
    enabled: !!selectedClientId,
  });

  const uploadMutation = useMutation({
    mutationFn: (file: File) =>
      uploadFile<Media>(`/clients/${selectedClientId}/media`, file),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["media", selectedClientId] });
      toast.success(t("toast.mediaUploaded"));
    },
    onError: (err) =>
      setError(err instanceof ApiRequestError ? err.message : t("media.uploadError")),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) =>
      apiFetch(`/clients/${selectedClientId}/media/${id}`, { method: "DELETE" }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["media", selectedClientId] });
      toast.success(t("toast.mediaDeleted"));
    },
    onError: (err) =>
      toast.error(err instanceof ApiRequestError ? err.message : t("toast.actionFailed")),
  });

  if (!selectedClient) return <EmptyState title={t("media.selectClient")} />;

  const media = mediaQuery.data ?? [];

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-text">{t("nav.library")}</h1>
          <p className="text-sm text-text-muted">
            {t("media.subtitle", { name: selectedClient.name })}
          </p>
        </div>
        {canUpload && (
          <>
            <input
              ref={fileInput}
              type="file"
              accept="image/jpeg,image/png,image/gif,image/webp,video/mp4,video/quicktime"
              className="hidden"
              onChange={(e) => {
                setError(null);
                const file = e.target.files?.[0];
                if (file) uploadMutation.mutate(file);
                e.target.value = "";
              }}
            />
            <Button
              size="sm"
              onClick={() => fileInput.current?.click()}
              loading={uploadMutation.isPending}
            >
              <Upload className="h-4 w-4" />
              {t("media.upload")}
            </Button>
          </>
        )}
      </div>

      {error && <p className="text-sm text-danger">{error}</p>}

      {mediaQuery.isLoading ? (
        <LoadingState />
      ) : mediaQuery.isError ? (
        <ErrorState
          message={t("media.loadError")}
          onRetry={() => mediaQuery.refetch()}
        />
      ) : media.length === 0 ? (
        <EmptyState
          title={t("media.emptyTitle")}
          description={
            canUpload ? t("media.emptyCanUpload") : t("media.emptyNoUpload")
          }
        />
      ) : (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
          {media.map((m) => (
            <div
              key={m.id}
              className="group relative overflow-hidden rounded-lg border border-border bg-surface"
            >
              <div className="aspect-square">
                {m.type === "IMAGE" ? (
                  <AuthImage
                    src={m.url}
                    alt={m.fileName}
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <div className="flex h-full w-full items-center justify-center bg-bg-subtle">
                    <Film className="h-8 w-8 text-text-subtle" />
                  </div>
                )}
              </div>
              <div className="flex items-center justify-between gap-1 px-2 py-1.5">
                <span className="truncate text-xs text-text-muted" title={m.fileName}>
                  {m.fileName}
                </span>
                <span className="shrink-0 text-xs text-text-subtle">
                  {formatSize(m.sizeBytes)}
                </span>
              </div>
              {canUpload && (
                <button
                  onClick={() => deleteMutation.mutate(m.id)}
                  className="absolute right-1.5 top-1.5 rounded-md bg-bg/80 p-1 opacity-0 transition-opacity hover:bg-bg group-hover:opacity-100"
                  aria-label={t("media.deleteMedia")}
                >
                  <Trash2 className="h-4 w-4 text-danger" />
                </button>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
