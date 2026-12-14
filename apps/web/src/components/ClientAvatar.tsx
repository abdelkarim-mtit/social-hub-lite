import { AuthImage } from "@/components/AuthImage";
import { cn } from "@/lib/utils";
import type { Client } from "@/types";

// Client logo/avatar, or a colored initial fallback. `size` in px.
export function ClientAvatar({
  client,
  size = 36,
  className,
}: {
  client: Pick<Client, "name" | "avatarUrl">;
  size?: number;
  className?: string;
}) {
  const style = { width: size, height: size };
  if (client.avatarUrl) {
    return (
      <div
        style={style}
        className={cn("shrink-0 overflow-hidden rounded-full", className)}
      >
        <AuthImage
          src={client.avatarUrl}
          alt={client.name}
          className="h-full w-full object-cover"
        />
      </div>
    );
  }
  return (
    <div
      style={style}
      className={cn(
        "flex shrink-0 items-center justify-center rounded-full bg-bg-subtle text-sm font-medium text-text-muted",
        className,
      )}
    >
      {client.name[0]?.toUpperCase() ?? "?"}
    </div>
  );
}
