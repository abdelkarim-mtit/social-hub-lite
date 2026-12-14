import { Navigate, Route, Routes } from "react-router-dom";
import { RequireAuth } from "@/components/RequireAuth";
import { AppShell } from "@/components/layout/AppShell";
import { LoginPage } from "@/pages/LoginPage";
import { DashboardPage } from "@/pages/DashboardPage";
import { ClientsPage } from "@/pages/ClientsPage";
import { ConnectionsPage } from "@/pages/ConnectionsPage";
import { PublicacoesPage } from "@/pages/PublicacoesPage";
import { ArtigosPage } from "@/pages/ArtigosPage";
import { MensagensPage } from "@/pages/MensagensPage";
import { CalendarPage } from "@/pages/CalendarPage";
import { MediaPage } from "@/pages/MediaPage";
import { TeamPage } from "@/pages/TeamPage";
import { SettingsPage } from "@/pages/SettingsPage";

export function App() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />

      <Route element={<RequireAuth />}>
        <Route element={<AppShell />}>
          <Route index element={<DashboardPage />} />
          <Route path="clientes" element={<ClientsPage />} />
          <Route path="conexoes" element={<ConnectionsPage />} />
          <Route path="publicacoes" element={<PublicacoesPage />} />
          <Route path="artigos" element={<ArtigosPage />} />
          <Route path="equipe" element={<TeamPage />} />
          <Route path="mensagens" element={<MensagensPage />} />
          <Route path="calendario" element={<CalendarPage />} />
          <Route path="biblioteca" element={<MediaPage />} />
          <Route path="configuracoes" element={<SettingsPage />} />
        </Route>
      </Route>

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
