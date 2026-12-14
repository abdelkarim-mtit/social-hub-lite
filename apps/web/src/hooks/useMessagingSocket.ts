import { useEffect } from "react";
import { io, type Socket } from "socket.io-client";
import { getAccessToken } from "@/lib/api";

// One shared socket for the app. Best-effort real-time: if it fails to connect,
// the query refetchInterval keeps the inbox updated anyway.
let socket: Socket | null = null;

function getSocket(): Socket {
  if (!socket) {
    socket = io({ auth: { token: getAccessToken() }, autoConnect: false });
  }
  return socket;
}

export function useMessagingSocket(
  clientId: string | null,
  onUpdate: () => void,
): void {
  useEffect(() => {
    if (!clientId) return;
    const s = getSocket();
    s.auth = { token: getAccessToken() };
    if (!s.connected) s.connect();

    const subscribe = () => s.emit("subscribe", { clientId });
    s.on("connect", subscribe);
    if (s.connected) subscribe();
    s.on("updated", onUpdate);

    return () => {
      s.off("updated", onUpdate);
      s.off("connect", subscribe);
    };
  }, [clientId, onUpdate]);
}
