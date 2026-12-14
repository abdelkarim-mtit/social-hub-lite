import { NavLink } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { Layers } from "lucide-react";
import { cn } from "@/lib/utils";
import { navItems } from "./nav";
import { ClientSelector } from "./ClientSelector";

export function Sidebar() {
  const { t } = useTranslation();
  return (
    <aside className="hidden h-full w-60 shrink-0 flex-col border-r border-border bg-bg-subtle md:flex">
      <div className="flex h-14 items-center gap-2 px-4">
        <div className="flex h-7 w-7 items-center justify-center rounded-md bg-primary text-primary-foreground">
          <Layers className="h-4 w-4" />
        </div>
        <span className="font-semibold text-text">Social Hub</span>
      </div>

      <div className="px-3 pb-2">
        <ClientSelector />
      </div>

      <nav className="flex-1 space-y-0.5 overflow-y-auto px-3 py-2">
        {navItems.map(({ to, labelKey, icon: Icon }) => (
          <NavLink
            key={to}
            to={to}
            end={to === "/"}
            className={({ isActive }) =>
              cn(
                "flex items-center gap-3 rounded-md px-3 py-2 text-sm font-medium transition-colors",
                isActive
                  ? "bg-surface text-text shadow-sm"
                  : "text-text-muted hover:bg-surface-hover hover:text-text",
              )
            }
          >
            <Icon className="h-[18px] w-[18px]" />
            {t(labelKey)}
          </NavLink>
        ))}
      </nav>
    </aside>
  );
}
