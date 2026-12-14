import { useEffect, useState } from "react";
import { ImageOff } from "lucide-react";
import { fetchBlobUrl } from "@/lib/api";
import { cn } from "@/lib/utils";

// Renders a protected image by fetching it with auth and turning it into an
// object URL (the raw media endpoint requires a Bearer token, so a plain <img>
// src would 401).
export function AuthImage({
  src,
  alt,
  className,
}: {
  src: string;
  alt: string;
  className?: string;
}) {
  const [url, setUrl] = useState<string | null>(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    let active = true;
    let objectUrl: string | null = null;
    setUrl(null);
    setError(false);
    fetchBlobUrl(src)
      .then((u) => {
        if (active) {
          objectUrl = u;
          setUrl(u);
        } else {
          URL.revokeObjectURL(u);
        }
      })
      .catch(() => active && setError(true));
    return () => {
      active = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [src]);

  if (error) {
    return (
      <div className={cn("flex items-center justify-center bg-bg-subtle", className)}>
        <ImageOff className="h-5 w-5 text-text-subtle" />
      </div>
    );
  }
  if (!url) {
    return <div className={cn("animate-pulse bg-bg-subtle", className)} />;
  }
  return <img src={url} alt={alt} className={className} />;
}
