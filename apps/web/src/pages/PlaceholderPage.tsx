import { useTranslation } from "react-i18next";
import { Construction } from "lucide-react";
import { Card } from "@/components/ui";

// Honest placeholder for modules that arrive in later phases — clearly labeled,
// never faked. See docs/07 + the "no fake functionality" rule.
export function PlaceholderPage({
  title,
  phase,
}: {
  title: string;
  phase: string;
}) {
  const { t } = useTranslation();
  return (
    <div className="space-y-5">
      <h1 className="text-xl font-semibold text-text">{title}</h1>
      <Card className="flex flex-col items-center gap-3 py-16 text-center">
        <div className="rounded-full bg-bg-subtle p-3 text-text-subtle">
          <Construction className="h-6 w-6" />
        </div>
        <div>
          <p className="font-medium text-text">{t("placeholder.underConstruction")}</p>
          <p className="mt-1 text-sm text-text-muted">
            {t("placeholder.comingIn", { phase })}
          </p>
        </div>
      </Card>
    </div>
  );
}
