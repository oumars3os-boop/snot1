"use client";

import { useEffect, useState, useRef } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { ChannelLite } from "@/lib/catalog";
import ChannelCard from "./ChannelCard";

export default function ClientChannelsView({ items }: { items: ChannelLite[] }) {
  const router = useRouter();
  const [tab, setTab] = useState<"favorites" | "all">("favorites");
  const [favIds, setFavIds] = useState<string[]>([]);
  const [lastWatchedId, setLastWatchedId] = useState<string | null>(null);
  const [countdown, setCountdown] = useState<number | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);
  const timerRef = useRef<NodeJS.Timeout | null>(null);

  // Vérification régulière de la session (déconnexion automatique si connecté sur un autre appareil)
  useEffect(() => {
    fetch("/api/auth/me")
      .then((res) => res.json())
      .then((data) => {
        if (data.revoked && data.error) {
          setAuthError(data.error);
          setTimeout(() => router.push("/login?notice=" + encodeURIComponent(data.error)), 2000);
        }
      })
      .catch(() => {});
  }, [router]);

  function loadFavs() {
    try {
      const favs: string[] = JSON.parse(localStorage.getItem("snot_favs") || "[]");
      const last = localStorage.getItem("snot_last_watched");
      setFavIds(favs);
      setLastWatchedId(last);
      if (favs.length === 0 && !localStorage.getItem("snot_tab_chosen")) {
        setTab("all");
      }
    } catch {
      setTab("all");
    }
  }

  useEffect(() => {
    loadFavs();
    const handleUpdate = (e: any) => {
      if (e?.detail) setFavIds(e.detail);
      else loadFavs();
    };
    window.addEventListener("snot_favs_updated", handleUpdate);
    return () => window.removeEventListener("snot_favs_updated", handleUpdate);
  }, []);

  const favoriteChannels = items.filter((c) => favIds.includes(c.id));
  const autoPlayChannel = favoriteChannels.find((c) => c.id === lastWatchedId) || favoriteChannels[0] || (items.find((c) => c.id === lastWatchedId) || items[0]);

  // Compte à rebours 0 -> 3 secondes réinitialisé et déclenché à CHAQUE SÉLECTION de Favoris
  useEffect(() => {
    if (tab !== "favorites" || !autoPlayChannel) {
      if (timerRef.current) clearInterval(timerRef.current);
      setCountdown(null);
      return;
    }

    setCountdown(0);
    let count = 0;
    timerRef.current = setInterval(() => {
      count += 1;
      setCountdown(count);
      if (count >= 3) {
        if (timerRef.current) clearInterval(timerRef.current);
        setCountdown(null);
        router.push(`/watch/${encodeURIComponent(autoPlayChannel.id)}`);
      }
    }, 1000);

    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, [tab, autoPlayChannel, router]);

  function cancelTimer() {
    if (timerRef.current) clearInterval(timerRef.current);
    setCountdown(null);
  }

  function selectTab(t: "favorites" | "all") {
    cancelTimer();
    try {
      sessionStorage.removeItem("snot_returned_menu");
      localStorage.setItem("snot_tab_chosen", "true");
    } catch {
      // Ignorer
    }
    setTab(t);
  }

  return (
    <div className="space-y-6">
      {/* Alerte si le compte a été connecté sur un autre appareil */}
      {authError && (
        <div className="rounded-2xl border border-red-900 bg-red-950/80 p-4 text-center text-sm font-bold text-red-200 shadow-2xl animate-bounce">
          ⚠️ {authError}
        </div>
      )}

      {/* Barre de sélection Favoris / Toutes les chaînes */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between rounded-2xl border border-zinc-800 bg-zinc-900/60 p-4">
        <div className="flex gap-2">
          <button
            onClick={() => selectTab("favorites")}
            className={
              "flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold transition focus:outline-none focus:ring-4 focus:ring-brand-500 " +
              (tab === "favorites" ? "bg-brand-600 text-white shadow-lg" : "border border-zinc-800 bg-zinc-950 text-zinc-400 hover:bg-zinc-900")
            }
          >
            ⭐ Mes favoris ({favoriteChannels.length})
          </button>
          <button
            onClick={() => selectTab("all")}
            className={
              "flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold transition focus:outline-none focus:ring-4 focus:ring-brand-500 " +
              (tab === "all" ? "bg-brand-600 text-white shadow-lg" : "border border-zinc-800 bg-zinc-950 text-zinc-400 hover:bg-zinc-900")
            }
          >
            📺 Toutes les chaînes ({items.length})
          </button>
        </div>

        {tab === "favorites" && autoPlayChannel && (
          <Link
            href={`/watch/${encodeURIComponent(autoPlayChannel.id)}`}
            onClick={cancelTimer}
            className="flex items-center justify-center gap-2 rounded-xl bg-amber-500/20 border border-amber-500/40 px-4 py-2 text-xs font-bold text-amber-300 hover:bg-amber-500/30 transition animate-pulse"
          >
            {countdown !== null ? (
              <span>⏳ Lancement automatique dans {countdown}/3s... ({autoPlayChannel.name})</span>
            ) : (
              <span>▶️ Lancer en plein écran 4K ({autoPlayChannel.name})</span>
            )}
          </Link>
        )}
      </div>

      {/* Vue Favoris */}
      {tab === "favorites" && (
        <section className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-bold text-white">Vos chaînes favorites ({favoriteChannels.length})</h2>
            <p className="text-xs text-zinc-400">
              {countdown !== null
                ? `⏳ Lancement automatique : ${countdown}/3 sec`
                : "Cliquez sur ⭐ sur n'importe quelle chaîne pour l'ajouter ou la retirer."}
            </p>
          </div>

          {favoriteChannels.length === 0 ? (
            <div className="rounded-2xl border border-zinc-800 bg-zinc-900/40 p-8 text-center space-y-3">
              <p className="text-sm text-zinc-400">Vous n'avez pas encore de chaînes favorites.</p>
              <button
                onClick={() => selectTab("all")}
                className="rounded-xl bg-brand-600 px-4 py-2 text-xs font-semibold text-white hover:bg-brand-500"
              >
                Parcourir toutes les chaînes et cliquer sur ⭐
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
              {favoriteChannels.map((c) => (
                <div key={c.id} onClick={cancelTimer}>
                  <ChannelCard channel={c} />
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* Vue Toutes les chaînes (Aucun décompte activé) */}
      {tab === "all" && (
        <section className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-bold text-white">Toutes les chaînes en direct</h2>
            <p className="text-xs text-zinc-400">Cochez l'étoile ⭐ pour ajouter à vos favoris en temps réel</p>
          </div>

          {items.length === 0 ? (
            <p className="rounded-xl border border-zinc-800 bg-zinc-900 p-6 text-sm text-zinc-400">
              Aucune chaîne disponible.
            </p>
          ) : (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
              {items.map((c) => (
                <div key={c.id} onClick={cancelTimer}>
                  <ChannelCard channel={c} />
                </div>
              ))}
            </div>
          )}
        </section>
      )}
    </div>
  );
}
