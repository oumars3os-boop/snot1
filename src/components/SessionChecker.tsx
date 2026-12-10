"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

export default function SessionChecker() {
  const router = useRouter();

  useEffect(() => {
    const interval = setInterval(async () => {
      try {
        const res = await fetch("/api/session/check", { credentials: "same-origin" });
        if (res.status === 401) {
          router.push("/login?reason=another_device");
          router.refresh();
        }
      } catch {
        // Ignorer les erreurs réseau temporaires
      }
    }, 20000); // Toutes les 20 secondes

    return () => clearInterval(interval);
  }, [router]);

  return null;
}
