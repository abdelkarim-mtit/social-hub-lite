import {
  createContext,
  useCallback,
  useContext,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import { useTranslation } from "react-i18next";
import { CheckCircle2, AlertCircle, Info, X } from "lucide-react";

type ToastType = "success" | "error" | "info";

interface Toast {
  id: number;
  type: ToastType;
  message: string;
}

interface ToastApi {
  success: (message: string) => void;
  error: (message: string) => void;
  info: (message: string) => void;
}

// Default to a no-op API so components used outside a provider (e.g. in unit
// tests) never crash — toasts are non-critical UX. main.tsx wraps the real app.
const NOOP: ToastApi = { success: () => {}, error: () => {}, info: () => {} };
const ToastContext = createContext<ToastApi>(NOOP);

const ICON = { success: CheckCircle2, error: AlertCircle, info: Info } as const;

// Tinted surface per type. All colors come from semantic tokens, so toasts
// follow the app's light/dark theme automatically.
const STYLE: Record<ToastType, string> = {
  success: "border-success/30 bg-success/10 text-success",
  error: "border-danger/30 bg-danger/10 text-danger",
  info: "border-info/30 bg-info/10 text-info",
};

const DURATION_MS = 7000;

export function ToastProvider({ children }: { children: ReactNode }) {
  const { t } = useTranslation();
  const [toasts, setToasts] = useState<Toast[]>([]);
  const nextId = useRef(0);

  const remove = useCallback((id: number) => {
    setToasts((ts) => ts.filter((x) => x.id !== id));
  }, []);

  const push = useCallback(
    (type: ToastType, message: string) => {
      const id = nextId.current++;
      setToasts((ts) => [...ts, { id, type, message }]);
      setTimeout(() => remove(id), DURATION_MS);
    },
    [remove],
  );

  // Stable API object — memoized once; `push` identity is stable.
  const api = useRef<ToastApi>({
    success: (m) => push("success", m),
    error: (m) => push("error", m),
    info: (m) => push("info", m),
  });

  return (
    <ToastContext.Provider value={api.current}>
      {children}
      {createPortal(
        <div
          className="pointer-events-none fixed top-16 end-4 z-[100] flex w-[calc(100%-2rem)] max-w-sm flex-col gap-2"
          role="status"
          aria-live="polite"
        >
          {toasts.map((toast) => {
            const Icon = ICON[toast.type];
            return (
              <div
                key={toast.id}
                className={
                  "animate-toast-in pointer-events-auto flex items-start gap-2 rounded-lg border px-3 py-2.5 shadow-lg " +
                  STYLE[toast.type]
                }
              >
                <Icon className="mt-0.5 h-4 w-4 shrink-0" />
                <span className="flex-1 text-sm text-text">{toast.message}</span>
                <button
                  type="button"
                  onClick={() => remove(toast.id)}
                  className="shrink-0 text-text-subtle hover:text-text"
                  aria-label={t("common.dismiss")}
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            );
          })}
        </div>,
        document.body,
      )}
    </ToastContext.Provider>
  );
}

// Access the toast API. Outside a <ToastProvider> this returns a no-op API.
export function useToast(): ToastApi {
  return useContext(ToastContext);
}
