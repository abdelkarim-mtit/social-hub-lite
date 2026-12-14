import { LogOut } from "lucide-react";
import { useTranslation } from "react-i18next";
import { useAuth } from "@/providers/AuthProvider";
import { useClients } from "@/providers/ClientProvider";
import { Badge, Button } from "@/components/ui";
import { ClientAvatar } from "@/components/ClientAvatar";
import { ThemeToggle } from "./ThemeToggle";
import { LanguageSwitcher } from "./LanguageSwitcher";
import { NotificationsBell } from "./NotificationsBell";

export function Header() {
  const { t } = useTranslation();
  const { user, role, logout } = useAuth();
  const { selectedClient } = useClients();

  return (
    <header className="flex h-14 items-center justify-between gap-3 border-b border-border bg-surface px-4">
      <div className="flex min-w-0 items-center gap-3">
        {selectedClient && <ClientAvatar client={selectedClient} size={36} />}
        <div className="min-w-0">
          <p className="truncate font-semibold text-text">
            {selectedClient ? selectedClient.name : t("common.appName")}
          </p>
          {selectedClient && (
            <p className="text-xs text-text-subtle">
              {t("header.connectedNetworks", {
                count: selectedClient.connectionsCount,
              })}
            </p>
          )}
        </div>
      </div>

      <div className="flex items-center gap-2">
        <NotificationsBell />
        <LanguageSwitcher />
        <ThemeToggle />
        <div className="hidden items-center gap-2 sm:flex">
          <div className="text-right">
            <p className="text-sm font-medium text-text">{user?.name}</p>
            <p className="text-xs text-text-subtle">{role}</p>
          </div>
          <Badge>{user?.name?.[0]?.toUpperCase() ?? "?"}</Badge>
        </div>
        <Button
          variant="ghost"
          size="sm"
          onClick={logout}
          aria-label={t("header.signOut")}
        >
          <LogOut className="h-4 w-4" />
        </Button>
      </div>
    </header>
  );
}
