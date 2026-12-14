"use client";

import { useEffect } from "react";
import { usePathname, useRouter } from "next/navigation";

export default function SessionChecker() {
  const router = useRouter();
  const pathname = usePathname();

  useEffect(() => {
    if (pathname === "/login" || pathname === "/register") return;

    // Tentative de resynchronisation automatique du cookie depuis localStorage (Anti-perte de cookie WebView TV)
    const storedToken = typeof window !== "undefined" ? localStorage.getItem("snot_native_token") : null;
    if (storedToken) {
      fetch("/api/auth/sync-token", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token: storedToken }),
        credentials: "include",
      }).catch(() => {});
    }

    const interval = setInterval(async () => {
      try {
        const res = await fetch("/api/session/check", {
          credentials: "same-origin",
          cache: "no-store",
        });
        if (res.status === 401) {
          // Si le cookie est expiré ou invalidé mais qu'un token local existe, on tente une resynchro avant de rediriger
          const token = localStorage.getItem("snot_native_token");
          if (token) {
            const syncRes = await fetch("/api/auth/sync-token", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ token }),
              credentials: "include",
            });
            if (syncRes.ok) return; // Session restaurée avec succès !
          }

          router.replace("/login?reason=another_device");
          router.refresh();
        }
      } catch {
        // Ignorer les erreurs réseau temporaires
      }
    }, 20000); // Toutes les 20 secondes

    return () => clearInterval(interval);
  }, [pathname, router]);

  return null;
}
