import i18n from "i18next";
import { initReactI18next } from "react-i18next";
import LanguageDetector from "i18next-browser-languagedetector";

import en from "./locales/en.json";
import de from "./locales/de.json";
import ru from "./locales/ru.json";
import es from "./locales/es.json";
import it from "./locales/it.json";
import pt from "./locales/pt.json";
import ro from "./locales/ro.json";
import tr from "./locales/tr.json";
import ar from "./locales/ar.json";

// Supported languages, labelled in their own script. English is the base/fallback.
export const LANGUAGES = [
  { code: "en", label: "English" },
  { code: "de", label: "Deutsch" },
  { code: "es", label: "Español" },
  { code: "it", label: "Italiano" },
  { code: "pt", label: "Português" },
  { code: "ro", label: "Română" },
  { code: "ru", label: "Русский" },
  { code: "tr", label: "Türkçe" },
  { code: "ar", label: "العربية" },
] as const;

export type LanguageCode = (typeof LANGUAGES)[number]["code"];

// Right-to-left scripts.
const RTL = new Set<string>(["ar"]);
export const isRtl = (lng: string): boolean => RTL.has(lng.split("-")[0] ?? lng);

const resources = {
  en: { translation: en },
  de: { translation: de },
  ru: { translation: ru },
  es: { translation: es },
  it: { translation: it },
  pt: { translation: pt },
  ro: { translation: ro },
  tr: { translation: tr },
  ar: { translation: ar },
};

// Reflect the active language on <html> (lang + dir) so RTL and a11y work.
function applyDocumentLang(lng: string): void {
  const base = lng.split("-")[0] ?? lng;
  document.documentElement.lang = base;
  document.documentElement.dir = isRtl(base) ? "rtl" : "ltr";
}

void i18n
  .use(LanguageDetector)
  .use(initReactI18next)
  .init({
    resources,
    fallbackLng: "en",
    supportedLngs: LANGUAGES.map((l) => l.code),
    nonExplicitSupportedLngs: true,
    interpolation: { escapeValue: false },
    react: { useSuspense: false },
    detection: {
      order: ["localStorage", "navigator"],
      lookupLocalStorage: "shl-lang",
      caches: ["localStorage"],
    },
  });

applyDocumentLang(i18n.language);
i18n.on("languageChanged", applyDocumentLang);

export default i18n;
