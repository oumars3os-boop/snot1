"use client";

import { useEffect, useRef } from "react";
import { usePathname, useRouter } from "next/navigation";

export default function RealtimeSubscriber() {
  const router = useRouter();
  const pathname = usePathname();
  const pathnameRef = useRef(pathname);
  pathnameRef.current = pathname;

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
            // Jamais de rafraîchissement de page pendant la lecture d'une vidéo.
            if (!pathnameRef.current?.startsWith("/watch")) router.refresh();
          } else if (payload.type === "session_revoked") {
            // Un événement de révocation peut arriver juste après une reconnexion
            // sur le même navigateur. Ne rediriger que si le cookie courant est
            // réellement devenu invalide côté serveur.
            void fetch("/api/session/check", {
              credentials: "same-origin",
              cache: "no-store",
            })
              .then((res) => {
                if (res.status === 401) {
                  router.replace("/login?reason=another_device");
                  router.refresh();
                }
              })
              .catch(() => {
                // Une panne réseau temporaire ne doit pas déconnecter l'utilisateur.
              });
          } else if (payload.type === "account_suspended") {
            router.push("/login?reason=suspended");
            router.refresh();
          } else if (payload.type === "client_list_update") {
            window.dispatchEvent(new CustomEvent("snot_client_list_updated"));
            if (!pathnameRef.current?.startsWith("/watch")) router.refresh();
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
