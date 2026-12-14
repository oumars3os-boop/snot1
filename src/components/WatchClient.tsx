"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { openInVlc } from "@/lib/vlc";

export default function WatchClient({
  url, title, backHref,
}: {
  url: string; title: string; kind: string; ext?: string; prevId: string | null; nextId: string | null; backHref: string;
  isClient: boolean; subscriptionExpiresAt: string | null; channelCacheScope: string;
}) {
  const router = useRouter();

  useEffect(() => {
    // Lancement automatique instantané dans l'application VLC
    try {
      openInVlc(url, title);
    } catch {
      // Fallback si bloqué
    }
  }, [url, title]);

  return (
    <div className="flex min-h-[70vh] flex-col items-center justify-center p-6 text-center space-y-6 select-none">
      <div className="rounded-3xl border border-zinc-800 bg-zinc-900 p-8 max-w-md w-full shadow-2xl space-y-5">
        <span className="text-6xl animate-pulse">📙</span>
        <div className="space-y-1">
          <h1 className="text-xl font-bold text-white">{title}</h1>
          <p className="text-xs text-zinc-400">Lecture exclusive via l'application externe VLC</p>
        </div>
        <button
          onClick={() => openInVlc(url, title)}
          className="w-full rounded-xl bg-orange-600 px-6 py-4 text-base font-bold text-white hover:bg-orange-500 shadow-xl transition focus:outline-none focus:ring-4 focus:ring-orange-500"
        >
          📙 Lancer dans VLC
        </button>
        <button
          onClick={() => router.push(backHref)}
          className="w-full rounded-xl border border-zinc-700 bg-zinc-950 px-6 py-3 text-sm font-semibold text-zinc-300 hover:bg-zinc-900 transition"
        >
          ← Retour aux chaînes
        </button>
      </div>
    </div>
  );
}
