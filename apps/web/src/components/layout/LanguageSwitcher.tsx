import { Globe } from "lucide-react";
import { useTranslation } from "react-i18next";
import { LANGUAGES } from "@/i18n";

// Language picker. Persists via the i18next detector (localStorage) and updates
// <html lang/dir> (so Arabic switches to RTL).
export function LanguageSwitcher() {
  const { i18n, t } = useTranslation();
  const current = (i18n.resolvedLanguage ?? i18n.language ?? "en").split("-")[0];

  return (
    <div className="relative flex items-center">
      <Globe className="pointer-events-none absolute left-2 h-4 w-4 text-text-muted" />
      <select
        aria-label={t("settings.language")}
        value={current}
        onChange={(e) => void i18n.changeLanguage(e.target.value)}
        className="h-9 cursor-pointer rounded-md border border-border bg-surface pe-2 ps-7 text-sm text-text hover:bg-surface-hover focus:outline-none focus:ring-1 focus:ring-primary"
      >
        {LANGUAGES.map((l) => (
          <option key={l.code} value={l.code}>
            {l.label}
          </option>
        ))}
      </select>
    </div>
  );
}
