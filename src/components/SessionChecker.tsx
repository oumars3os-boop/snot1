"use client";

import { useEffect } from "react";
import { usePathname, useRouter } from "next/navigation";

export default function SessionChecker() {
  const router = useRouter();
  const pathname = usePathname();

  useEffect(() => {
    if (pathname === "/login" || pathname === "/register") return;
    const interval = setInterval(async () => {
      try {
        const res = await fetch("/api/session/check", {
          credentials: "same-origin",
          cache: "no-store",
        });
        if (res.status === 401) {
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
