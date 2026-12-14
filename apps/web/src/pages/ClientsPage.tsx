import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Plus, Search, Share2, Trash2 } from "lucide-react";
import { createClientSchema, type CreateClientInput } from "@shl/validation";
import { apiFetch, ApiRequestError } from "@/lib/api";
import { useAuth } from "@/providers/AuthProvider";
import { useClients } from "@/providers/ClientProvider";
import { useToast } from "@/providers/ToastProvider";
import { ClientAvatar } from "@/components/ClientAvatar";
import { ClientAvatarUpload } from "@/components/ClientAvatarUpload";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import type { Client } from "@/types";
import {
  Button,
  Card,
  EmptyState,
  ErrorState,
  Input,
  Label,
  LoadingState,
  Textarea,
} from "@/components/ui";

export function ClientsPage() {
  const { t } = useTranslation();
  const toast = useToast();
  const { isAdmin } = useAuth();
  const { clients, isLoading, isError, refetch, setSelectedClientId } = useClients();
  const queryClient = useQueryClient();
  const [search, setSearch] = useState("");
  const [showForm, setShowForm] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [deletingClient, setDeletingClient] = useState<Client | null>(null);

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<CreateClientInput>({ resolver: zodResolver(createClientSchema) });

  const createMutation = useMutation({
    mutationFn: (input: CreateClientInput) =>
      apiFetch<Client>("/clients", { method: "POST", body: input }),
    onSuccess: async (client) => {
      await queryClient.invalidateQueries({ queryKey: ["clients"] });
      setSelectedClientId(client.id);
      reset();
      setShowForm(false);
      toast.success(t("toast.clientCreated"));
    },
    onError: (err) =>
      setFormError(
        err instanceof ApiRequestError ? err.message : t("clients.createError"),
      ),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => apiFetch(`/clients/${id}`, { method: "DELETE" }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["clients"] });
      setDeletingClient(null);
      toast.success(t("toast.clientDeleted"));
    },
    onError: (err) =>
      toast.error(err instanceof ApiRequestError ? err.message : t("toast.actionFailed")),
  });

  const filtered = useMemo(
    () =>
      clients.filter((c) =>
        c.name.toLowerCase().includes(search.trim().toLowerCase()),
      ),
    [clients, search],
  );

  const onSubmit = (values: CreateClientInput) => {
    setFormError(null);
    createMutation.mutate(values);
  };

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-text">{t("nav.clients")}</h1>
          <p className="text-sm text-text-muted">
            {t("clients.subtitle")}
          </p>
        </div>
        {isAdmin && !showForm && (
          <Button size="sm" onClick={() => setShowForm(true)}>
            <Plus className="h-4 w-4" />
            {t("clients.newClient")}
          </Button>
        )}
      </div>

      {showForm && (
        <Card>
          <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
            <div>
              <Label htmlFor="name">{t("common.name")}</Label>
              <Input id="name" placeholder={t("clients.namePlaceholder")} {...register("name")} />
              {errors.name && (
                <p className="mt-1 text-xs text-danger">{t(errors.name.message ?? "")}</p>
              )}
            </div>
            <div>
              <Label htmlFor="description">{t("clients.descriptionLabel")}</Label>
              <Textarea
                id="description"
                placeholder={t("clients.descriptionPlaceholder")}
                {...register("description")}
              />
            </div>
            {formError && <p className="text-sm text-danger">{formError}</p>}
            <div className="flex gap-2">
              <Button type="submit" size="sm" loading={isSubmitting}>
                {t("clients.create")}
              </Button>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => {
                  setShowForm(false);
                  setFormError(null);
                  reset();
                }}
              >
                {t("clients.cancel")}
              </Button>
            </div>
          </form>
        </Card>
      )}

      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-text-subtle" />
        <Input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder={t("clients.searchPlaceholder")}
          className="pl-9"
        />
      </div>

      {isLoading ? (
        <LoadingState />
      ) : isError ? (
        <ErrorState message={t("clients.loadError")} onRetry={refetch} />
      ) : filtered.length === 0 ? (
        <EmptyState
          title={search ? t("clients.noneFoundTitle") : t("clients.noneTitle")}
          description={
            search
              ? t("clients.searchHint")
              : isAdmin
                ? t("clients.createFirst")
                : t("clients.askAdmin")
          }
          action={
            isAdmin && !search && !showForm ? (
              <Button size="sm" onClick={() => setShowForm(true)}>
                <Plus className="h-4 w-4" />
                {t("clients.newClient")}
              </Button>
            ) : undefined
          }
        />
      ) : (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {filtered.map((c) => (
            <div
              key={c.id}
              className="relative rounded-lg border border-border bg-surface"
            >
              <button
                onClick={() => setSelectedClientId(c.id)}
                className="flex w-full items-start gap-3 rounded-lg p-4 text-left transition-colors hover:bg-surface-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <ClientAvatar client={c} size={40} />
                <div className="min-w-0 flex-1">
                  <p className="truncate pr-6 font-medium text-text">{c.name}</p>
                  {c.description && (
                    <p className="mt-1 line-clamp-2 text-sm text-text-muted">
                      {c.description}
                    </p>
                  )}
                  <div className="mt-2 flex items-center gap-1.5 text-xs text-text-subtle">
                    <Share2 className="h-3.5 w-3.5" />
                    {t("clients.networksCount", { count: c.connectionsCount })}
                  </div>
                </div>
              </button>
              {isAdmin && (
                <>
                  <ClientAvatarUpload clientId={c.id} />
                  <button
                    type="button"
                    onClick={() => setDeletingClient(c)}
                    className="absolute right-9 top-2 rounded-md bg-bg/80 p-1 text-text-muted hover:bg-bg hover:text-danger"
                    aria-label={t("clients.deleteClient")}
                    title={t("clients.deleteClient")}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </>
              )}
            </div>
          ))}
        </div>
      )}

      <ConfirmDialog
        open={!!deletingClient}
        title={t("clients.deleteClient")}
        message={t("clients.deleteMessage", { name: deletingClient?.name })}
        loading={deleteMutation.isPending}
        onConfirm={() => deletingClient && deleteMutation.mutate(deletingClient.id)}
        onCancel={() => setDeletingClient(null)}
      />
    </div>
  );
}
