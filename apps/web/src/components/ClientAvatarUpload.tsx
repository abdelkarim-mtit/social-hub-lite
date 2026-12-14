import { useRef } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Camera } from "lucide-react";
import { uploadFile } from "@/lib/api";
import type { Client } from "@/types";

// Small camera button that uploads a logo/avatar for a client.
export function ClientAvatarUpload({ clientId }: { clientId: string }) {
  const input = useRef<HTMLInputElement>(null);
  const queryClient = useQueryClient();

  const mutation = useMutation({
    mutationFn: (file: File) =>
      uploadFile<Client>(`/clients/${clientId}/avatar`, file),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["clients"] }),
  });

  return (
    <>
      <input
        ref={input}
        type="file"
        accept="image/jpeg,image/png,image/webp,image/gif"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) mutation.mutate(file);
          e.target.value = "";
        }}
      />
      <button
        type="button"
        onClick={() => input.current?.click()}
        className="absolute right-2 top-2 rounded-md bg-bg/80 p-1 text-text-muted hover:bg-bg hover:text-text"
        aria-label="Trocar logo"
        title="Trocar logo"
      >
        <Camera className="h-3.5 w-3.5" />
      </button>
    </>
  );
}
