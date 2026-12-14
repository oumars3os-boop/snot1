"use client";

import { useEffect } from "react";
import { usePathname, useRouter } from "next/navigation";
import { safeStorage } from "@/lib/safeStorage";

export default function SessionChecker() {
  const router = useRouter();
  const pathname = usePathname();

  useEffect(() => {
    if (pathname === "/login" || pathname === "/register") return;

    // Tentative de resynchronisation automatique du cookie (Anti-perte de cookie sur anciens WebViews Android TV)
    const storedToken = safeStorage.getItem("snot_native_token");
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
          const token = safeStorage.getItem("snot_native_token");
          if (token) {
            const syncRes = await fetch("/api/auth/sync-token", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ token }),
              credentials: "include",
            });
            if (syncRes.ok) return; // Session restaurée sans rechargement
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
