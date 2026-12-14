import { useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { changePasswordSchema, type ChangePasswordInput } from "@shl/validation";
import { apiFetch, ApiRequestError } from "@/lib/api";
import { useAuth } from "@/providers/AuthProvider";
import { useTheme } from "@/providers/ThemeProvider";
import { Button, Card, Input, Label } from "@/components/ui";

export function SettingsPage() {
  const { t } = useTranslation();
  const { user, role } = useAuth();
  const { theme, toggle } = useTheme();
  const [ok, setOk] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<ChangePasswordInput>({ resolver: zodResolver(changePasswordSchema) });

  const mutation = useMutation({
    mutationFn: (dto: ChangePasswordInput) =>
      apiFetch("/auth/change-password", { method: "POST", body: dto }),
    onSuccess: () => {
      setOk(true);
      setServerError(null);
      reset();
      setTimeout(() => setOk(false), 4000);
    },
    onError: (err) =>
      setServerError(
        err instanceof ApiRequestError ? err.message : t("settings.changePasswordError"),
      ),
  });

  return (
    <div className="max-w-xl space-y-6">
      <h1 className="text-xl font-semibold text-text">{t("nav.settings")}</h1>

      <Card className="space-y-3">
        <h2 className="font-medium text-text">{t("settings.account")}</h2>
        <div className="grid grid-cols-[120px_1fr] gap-y-2 text-sm">
          <span className="text-text-muted">{t("common.name")}</span>
          <span className="text-text">{user?.name}</span>
          <span className="text-text-muted">{t("auth.email")}</span>
          <span className="text-text">{user?.email}</span>
          <span className="text-text-muted">{t("settings.role")}</span>
          <span className="text-text">{role}</span>
        </div>
      </Card>

      <Card className="space-y-3">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="font-medium text-text">{t("settings.appearance")}</h2>
            <p className="text-sm text-text-muted">{t("settings.themeDesc")}</p>
          </div>
          <Button variant="secondary" size="sm" onClick={toggle}>
            {theme === "dark" ? t("settings.lightTheme") : t("settings.darkTheme")}
          </Button>
        </div>
      </Card>

      <Card>
        <h2 className="mb-3 font-medium text-text">{t("settings.changePassword")}</h2>
        <form
          onSubmit={handleSubmit((v) => {
            setServerError(null);
            mutation.mutate(v);
          })}
          className="space-y-4"
          noValidate
        >
          <div>
            <Label htmlFor="current">{t("settings.currentPassword")}</Label>
            <Input
              id="current"
              type="password"
              autoComplete="current-password"
              {...register("currentPassword")}
            />
            {errors.currentPassword && (
              <p className="mt-1 text-xs text-danger">
                {t(errors.currentPassword.message ?? "")}
              </p>
            )}
          </div>
          <div>
            <Label htmlFor="new">{t("settings.newPassword")}</Label>
            <Input
              id="new"
              type="password"
              autoComplete="new-password"
              {...register("newPassword")}
            />
            {errors.newPassword && (
              <p className="mt-1 text-xs text-danger">{t(errors.newPassword.message ?? "")}</p>
            )}
          </div>

          {serverError && <p className="text-sm text-danger">{serverError}</p>}
          {ok && (
            <p className="text-sm text-success">{t("settings.passwordChanged")}</p>
          )}

          <Button type="submit" loading={isSubmitting}>
            {t("settings.saveNewPassword")}
          </Button>
        </form>
      </Card>
    </div>
  );
}
