import { useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Navigate, useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { Layers } from "lucide-react";
import { loginSchema, type LoginInput } from "@shl/validation";
import { useAuth } from "@/providers/AuthProvider";
import { ApiRequestError } from "@/lib/api";
import { Button, Card, Input, Label } from "@/components/ui";

export function LoginPage() {
  const { t } = useTranslation();
  const { user, loading, login } = useAuth();
  const navigate = useNavigate();
  const [serverError, setServerError] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<LoginInput>({ resolver: zodResolver(loginSchema) });

  if (!loading && user) return <Navigate to="/" replace />;

  const onSubmit = async (values: LoginInput) => {
    setServerError(null);
    try {
      await login(values.email, values.password);
      navigate("/", { replace: true });
    } catch (err) {
      setServerError(
        err instanceof ApiRequestError ? err.message : t("auth.loginError"),
      );
    }
  };

  return (
    <div className="flex min-h-full items-center justify-center bg-bg px-4 py-12">
      <div className="w-full max-w-sm">
        <div className="mb-6 flex flex-col items-center gap-2 text-center">
          <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-primary text-primary-foreground">
            <Layers className="h-5 w-5" />
          </div>
          <h1 className="text-xl font-semibold text-text">{t("common.appName")}</h1>
          <p className="text-sm text-text-muted">{t("auth.loginSubtitle")}</p>
        </div>

        <Card>
          <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
            <div>
              <Label htmlFor="email">{t("auth.email")}</Label>
              <Input
                id="email"
                type="email"
                autoComplete="email"
                placeholder={t("auth.emailPlaceholder")}
                {...register("email")}
              />
              {errors.email && (
                <p className="mt-1 text-xs text-danger">{t(errors.email.message ?? "")}</p>
              )}
            </div>

            <div>
              <Label htmlFor="password">{t("auth.password")}</Label>
              <Input
                id="password"
                type="password"
                autoComplete="current-password"
                placeholder="••••••••"
                {...register("password")}
              />
              {errors.password && (
                <p className="mt-1 text-xs text-danger">{t(errors.password.message ?? "")}</p>
              )}
            </div>

            {serverError && (
              <div className="rounded-md border border-danger/30 bg-danger/10 px-3 py-2 text-sm text-danger">
                {serverError}
              </div>
            )}

            <Button type="submit" loading={isSubmitting} className="w-full">
              {t("auth.signIn")}
            </Button>
          </form>
        </Card>
      </div>
    </div>
  );
}
