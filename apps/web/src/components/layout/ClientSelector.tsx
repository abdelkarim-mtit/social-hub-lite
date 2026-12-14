import { useState } from "react";
import { Check, ChevronsUpDown } from "lucide-react";
import { useClients } from "@/providers/ClientProvider";
import { ClientAvatar } from "@/components/ClientAvatar";
import { cn } from "@/lib/utils";

// Global client selector. Changing it switches the whole app context. Custom
// dropdown (not a native <select>) so each client shows its logo/avatar.
export function ClientSelector() {
  const { clients, selectedClient, selectedClientId, setSelectedClientId, isLoading } =
    useClients();
  const [open, setOpen] = useState(false);

  if (isLoading) {
    return (
      <div className="h-9 w-full animate-pulse rounded-md border border-border bg-bg-subtle" />
    );
  }

  if (clients.length === 0) {
    return (
      <div className="rounded-md border border-dashed border-border px-3 py-2 text-xs text-text-subtle">
        Nenhum cliente ainda
      </div>
    );
  }

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="listbox"
        aria-expanded={open}
        className="flex h-9 w-full items-center gap-2 rounded-md border border-border bg-surface px-2 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        {selectedClient && <ClientAvatar client={selectedClient} size={24} />}
        <span className="min-w-0 flex-1 truncate text-sm font-medium text-text">
          {selectedClient?.name ?? "Selecionar cliente"}
        </span>
        <ChevronsUpDown className="h-4 w-4 shrink-0 text-text-subtle" />
      </button>

      {open && (
        <>
          <div className="fixed inset-0 z-10" onClick={() => setOpen(false)} />
          <ul
            role="listbox"
            className="absolute z-20 mt-1 max-h-72 w-full overflow-y-auto rounded-md border border-border bg-surface p-1 shadow-lg"
          >
            {clients.map((c) => {
              const active = c.id === selectedClientId;
              return (
                <li key={c.id}>
                  <button
                    type="button"
                    role="option"
                    aria-selected={active}
                    onClick={() => {
                      setSelectedClientId(c.id);
                      setOpen(false);
                    }}
                    className={cn(
                      "flex w-full items-center gap-2 rounded px-2 py-1.5 text-left text-sm transition-colors hover:bg-surface-hover",
                      active ? "text-text" : "text-text-muted",
                    )}
                  >
                    <ClientAvatar client={c} size={24} />
                    <span className="min-w-0 flex-1 truncate">{c.name}</span>
                    {active && <Check className="h-4 w-4 shrink-0 text-primary" />}
                  </button>
                </li>
              );
            })}
          </ul>
        </>
      )}
    </div>
  );
}
