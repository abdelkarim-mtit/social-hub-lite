import {
  LayoutDashboard,
  Briefcase,
  Send,
  FileText,
  MessageSquare,
  Calendar,
  Image,
  Plug,
  Users,
  Settings,
  type LucideIcon,
} from "lucide-react";

export interface NavItem {
  to: string;
  labelKey: string;
  icon: LucideIcon;
}

export const navItems: NavItem[] = [
  { to: "/", labelKey: "nav.dashboard", icon: LayoutDashboard },
  { to: "/clientes", labelKey: "nav.clients", icon: Briefcase },
  { to: "/publicacoes", labelKey: "nav.posts", icon: Send },
  { to: "/artigos", labelKey: "nav.articles", icon: FileText },
  { to: "/mensagens", labelKey: "nav.messages", icon: MessageSquare },
  { to: "/conexoes", labelKey: "nav.connections", icon: Plug },
  { to: "/calendario", labelKey: "nav.calendar", icon: Calendar },
  { to: "/biblioteca", labelKey: "nav.library", icon: Image },
  { to: "/equipe", labelKey: "nav.team", icon: Users },
  { to: "/configuracoes", labelKey: "nav.settings", icon: Settings },
];

// Shown in the compact mobile bottom nav.
export const mobileNavItems: NavItem[] = navItems.filter((i) =>
  ["/", "/clientes", "/publicacoes", "/mensagens"].includes(i.to),
);
