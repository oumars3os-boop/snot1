"use client";

import { useEffect, useState } from "react";

export default function BuildVersionChecker() {
  const [currentVersion, setCurrentVersion] = useState<string | null>(null);
  const [updateAvailable, setUpdateAvailable] = useState(false);

  useEffect(() => {
    let current: string | null = null;

    async function checkVersion() {
      try {
        const res = await fetch("/api/version", { cache: "no-store" });
        if (res.ok) {
          const data = await res.json();
          if (!current) {
            current = data.version;
            setCurrentVersion(data.version);
          } else if (data.version !== current) {
            setUpdateAvailable(true);
          }
        }
      } catch {
        // Ignorer les erreurs réseau temporaires
      }
    }

    checkVersion();
    const interval = setInterval(checkVersion, 30000); // Détection toutes les 30s

    const handleVisibilityChange = () => {
      if (document.visibilityState === "visible") {
        checkVersion();
      }
    };
    document.addEventListener("visibilitychange", handleVisibilityChange);

    return () => {
      clearInterval(interval);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, []);

  if (!updateAvailable) return null;

  return (
    <div className="fixed bottom-4 right-4 z-50 flex items-center gap-3 rounded-xl border border-brand-500 bg-zinc-900/95 p-4 shadow-2xl backdrop-blur animate-bounce">
      <span className="text-sm font-bold text-white">🚀 Nouvelle mise à jour disponible !</span>
      <button
        onClick={() => window.location.reload()}
        className="rounded-lg bg-brand-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-brand-500"
      >
        Mettre à jour
      </button>
    </div>
  );
}
