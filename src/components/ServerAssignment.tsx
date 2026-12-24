"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { Capacitor, registerPlugin } from "@capacitor/core";
import { safeStorage } from "@/lib/safeStorage";
import { SINGLE_ADDRESS } from "@/lib/servers";

const ServerSwitch = registerPlugin<{ use(options: { url: string }): Promise<void> }>("ServerSwitch");

// Envoie le client vers l'adresse choisie par l'administrateur.
export default function ServerAssignment() {
  const pathname = usePathname();

  useEffect(() => {
    if (pathname === "/login" || pathname === "/register") return;
    if (navigator.userAgent.includes("SNOTV-TVCI")) return; // l'application TVCI gère l'adresse
    void (async () => {
      try {
        // Adresse choisie à la main sur l'écran de connexion (web ; l'application le gère elle-même).
        if (!SINGLE_ADDRESS && !Capacitor.isNativePlatform() && safeStorage.getItem("snot_server_manual") === window.location.origin) return;
        const res = await fetch("/api/client/server", { cache: "no-store" });
        if (!res.ok) return;
        const { serverUrl } = await res.json();
        if (!serverUrl || new URL(serverUrl).origin === window.location.origin) return;
        if (Capacitor.isNativePlatform()) {
          await ServerSwitch.use({ url: serverUrl });
        } else if (!window.sessionStorage.getItem("snot_server_redirect")) {
          // Une seule redirection par onglet : évite une boucle si les deux bases diffèrent.
          window.sessionStorage.setItem("snot_server_redirect", "1");
          window.location.replace(serverUrl);
        }
      } catch {
        // Réseau indisponible : on reste sur l'adresse actuelle.
      }
    })();
  }, [pathname]);

  return null;
}
