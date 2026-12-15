"use client";

import { useEffect } from "react";
import { usePathname, useRouter } from "next/navigation";
import { safeStorage } from "@/lib/safeStorage";

export default function SessionChecker() {
  const router = useRouter();
  const pathname = usePathname();

  useEffect(() => {
    if (pathname === "/login" || pathname === "/register") return;

    let cancelled = false;
    let checking = false;

    const checkSession = async () => {
      if (checking || cancelled) return;
      checking = true;
      try {
        const res = await fetch("/api/session/check", {
          credentials: "same-origin",
          cache: "no-store",
        });
        if (cancelled) return;
        if (res.ok) return;
        // Une panne réseau ou une erreur serveur temporaire ne doit jamais
        // déconnecter l'utilisateur. La restauration n'est tentée que sur 401.
        if (res.status !== 401) return;

        // Un 401 isolé peut venir d'un WebView lent ou d'un cookie pas encore relu :
        // on revérifie après quelques secondes avant de toucher à la session.
        await new Promise((resolve) => setTimeout(resolve, 4000));
        if (cancelled) return;
        const recheck = await fetch("/api/session/check", {
          credentials: "same-origin",
          cache: "no-store",
        }).catch(() => null);
        if (cancelled || !recheck || recheck.status !== 401) return;

        const token = safeStorage.getItem("snot_native_token");
        if (token) {
          const syncRes = await fetch("/api/auth/sync-token", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ token }),
            credentials: "include",
            cache: "no-store",
          });
          if (cancelled) return;
          if (syncRes.ok) {
            router.refresh();
            return;
          }
        }

        if (!cancelled) {
          router.replace("/login?reason=another_device");
          router.refresh();
        }
      } catch {
        // Les erreurs réseau temporaires sont réessayées au prochain contrôle.
      } finally {
        checking = false;
      }
    };

    void checkSession();
    const interval = setInterval(() => void checkSession(), 20000);

    return () => {
      cancelled = true;
      clearInterval(interval);
    };
  }, [pathname, router]);

  return null;
}
