import { createContext, useContext, useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { apiFetch } from "@/lib/api";
import type { Client } from "@/types";

interface ClientContextValue {
  clients: Client[];
  selectedClient: Client | null;
  selectedClientId: string | null;
  setSelectedClientId: (id: string) => void;
  isLoading: boolean;
  isError: boolean;
  refetch: () => void;
}

const ClientContext = createContext<ClientContextValue | null>(null);
const STORAGE_KEY = "shl.selectedClient";

// Global client selector. Switching the selected client switches ALL context —
// queries that depend on it are keyed by selectedClientId so they refetch.
export function ClientProvider({ children }: { children: React.ReactNode }) {
  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ["clients"],
    queryFn: () => apiFetch<Client[]>("/clients"),
  });
  const clients = useMemo(() => data ?? [], [data]);

  const [selectedClientId, setSelected] = useState<string | null>(() => {
    try {
      return localStorage.getItem(STORAGE_KEY);
    } catch {
      return null;
    }
  });

  // Keep selection valid: pick the first client when none/invalid is selected.
  useEffect(() => {
    if (clients.length === 0) return;
    const valid = selectedClientId && clients.some((c) => c.id === selectedClientId);
    if (!valid) {
      setSelected(clients[0]!.id);
    }
  }, [clients, selectedClientId]);

  const setSelectedClientId = (id: string) => {
    setSelected(id);
    try {
      localStorage.setItem(STORAGE_KEY, id);
    } catch {
      /* ignore */
    }
  };

  const selectedClient =
    clients.find((c) => c.id === selectedClientId) ?? null;

  return (
    <ClientContext.Provider
      value={{
        clients,
        selectedClient,
        selectedClientId,
        setSelectedClientId,
        isLoading,
        isError,
        refetch,
      }}
    >
      {children}
    </ClientContext.Provider>
  );
}

export function useClients(): ClientContextValue {
  const ctx = useContext(ClientContext);
  if (!ctx) throw new Error("useClients must be used within ClientProvider");
  return ctx;
}
