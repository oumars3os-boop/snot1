"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

export default function RealtimeSubscriber() {
  const router = useRouter();

  useEffect(() => {
    let eventSource: EventSource | null = null;
    let retryTimeout: NodeJS.Timeout | null = null;

    function connect() {
      eventSource = new EventSource("/api/realtime");

      eventSource.onmessage = (e) => {
        try {
          const payload = JSON.parse(e.data);

          if (payload.type === "channel_update") {
            // Mettre à jour la vue des chaînes sans recharger toute la page
            window.dispatchEvent(new CustomEvent("snot_channels_updated"));
            router.refresh();
          } else if (payload.type === "session_revoked") {
            router.push("/login?reason=another_device");
            router.refresh();
          } else if (payload.type === "account_suspended") {
            router.push("/login?reason=suspended");
            router.refresh();
          } else if (payload.type === "client_list_update") {
            window.dispatchEvent(new CustomEvent("snot_client_list_updated"));
            router.refresh();
          }
        } catch {
          // Ignorer les messages de ping/keepalive
        }
      };

      eventSource.onerror = () => {
        eventSource?.close();
        // Reconnexion automatique après coupure réseau (5s)
        retryTimeout = setTimeout(connect, 5000);
      };
    }

    connect();

    return () => {
      if (retryTimeout) clearTimeout(retryTimeout);
      eventSource?.close();
    };
  }, [router]);

  return null;
}
