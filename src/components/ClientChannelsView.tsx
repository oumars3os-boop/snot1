"use client";

import { useEffect, useState, useRef } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { ChannelLite } from "@/lib/catalog";
import ChannelCard from "./ChannelCard";

export default function ClientChannelsView({ items }: { items: ChannelLite[] }) {
  const router = useRouter();
  const [tab, setTab] = useState<"favorites" | "all">("favorites");
  const [favIds, setFavIds] = useState<string[]>(() => items.map((channel) => channel.id));
  const [favoritesLoaded, setFavoritesLoaded] = useState(false);
  const [lastWatchedId, setLastWatchedId] = useState<string | null>(null);
  const [countdown, setCountdown] = useState<number | null>(null);
  const timerRef = useRef<NodeJS.Timeout | null>(null);

  async function loadFavs() {
    let cachedIds: string[] | null = null;
    try {
      const cached = localStorage.getItem("snot_favs");
      if (cached) cachedIds = JSON.parse(cached);
      const last = localStorage.getItem("snot_last_watched");
      setLastWatchedId(last);
    } catch {}

    setFavIds(cachedIds ?? items.map((channel) => channel.id));
    try {
      const res = await fetch("/api/client/favorites");
      if (!res.ok) throw new Error("Impossible de charger les favoris.");
      const data = await res.json();
      const ids: string[] = Array.isArray(data.ids) ? data.ids : [];
      setFavIds(ids);
      localStorage.setItem("snot_favs", JSON.stringify(ids));
    } catch (error) {
      console.error("Impossible de synchroniser les favoris.", error);
    } finally {
      setFavoritesLoaded(true);
    }
  }

  useEffect(() => {
    void loadFavs();
    const handleUpdate = (e: Event) => {
      const ids = (e as CustomEvent<unknown>).detail;
      if (Array.isArray(ids)) setFavIds(ids.filter((id): id is string => typeof id === "string"));
    };
    window.addEventListener("snot_favs_updated", handleUpdate);
    return () => window.removeEventListener("snot_favs_updated", handleUpdate);
  }, [items]);

  const favoriteChannels = items.filter((c) => favIds.includes(c.id));
  const autoPlayChannel = favoriteChannels.find((c) => c.id === lastWatchedId) || favoriteChannels[0];

  // Compte à rebours automatique 3 -> 2 -> 1 déclenché UNIQUEMENT sur l'option "Favoris" à chaque entrée
  useEffect(() => {
    try {
      const returned = sessionStorage.getItem("snot_returned_menu");
      if (returned || !favoritesLoaded || tab !== "favorites" || !autoPlayChannel) {
        if (timerRef.current) clearInterval(timerRef.current);
        setCountdown(null);
        return;
      }
    } catch {
      // Ignorer
    }

    setCountdown(1);
    let count = 1;
    timerRef.current = setInterval(() => {
      count -= 1;
      if (count <= 0) {
        if (timerRef.current) clearInterval(timerRef.current);
        setCountdown(null);
        router.push(`/watch/${encodeURIComponent(autoPlayChannel.id)}`);
      } else {
        setCountdown(count);
      }
    }, 1000);

    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, [tab, autoPlayChannel, favoritesLoaded, router]);

  function cancelTimer() {
    if (timerRef.current) clearInterval(timerRef.current);
    setCountdown(null);
    try {
      sessionStorage.setItem("snot_returned_menu", "true");
    } catch {
      // Ignorer
    }
  }

  function selectTab(t: "favorites" | "all") {
    cancelTimer();
    setTab(t);
    try {
      if (t === "favorites") {
        sessionStorage.removeItem("snot_returned_menu");
      }
      localStorage.setItem("snot_tab_chosen", "true");
    } catch {
      // Ignorer
    }
  }

  return (
    <div className="space-y-6">
      {/* Barre de sélection Favoris / Toutes les chaînes (Adaptative TV & Mobile) */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between rounded-2xl border border-zinc-800 bg-zinc-900/80 p-4 sm:p-6 shadow-xl">
        <div className="flex gap-3">
          <button
            onClick={() => selectTab("favorites")}
            className={
              "flex items-center gap-2 rounded-xl px-5 py-3 text-sm sm:text-base font-bold transition focus:outline-none focus:ring-4 focus:ring-brand-500 " +
              (tab === "favorites" ? "bg-brand-600 text-white shadow-lg scale-105" : "border border-zinc-800 bg-zinc-950 text-zinc-400 hover:bg-zinc-900")
            }
          >
            ⭐ Mes favoris ({favoriteChannels.length})
          </button>
          <button
            onClick={() => selectTab("all")}
            className={
              "flex items-center gap-2 rounded-xl px-5 py-3 text-sm sm:text-base font-bold transition focus:outline-none focus:ring-4 focus:ring-brand-500 " +
              (tab === "all" ? "bg-brand-600 text-white shadow-lg scale-105" : "border border-zinc-800 bg-zinc-950 text-zinc-400 hover:bg-zinc-900")
            }
          >
            📺 Mes chaînes TV ({items.length})
          </button>
        </div>

        {tab === "favorites" && autoPlayChannel && (
          <Link
            href={`/watch/${encodeURIComponent(autoPlayChannel.id)}`}
            onClick={cancelTimer}
            className="flex items-center justify-center gap-2 rounded-xl bg-amber-500/20 border border-amber-500/50 px-5 py-3 text-xs sm:text-sm font-bold text-amber-300 hover:bg-amber-500/30 transition animate-pulse focus:outline-none focus:ring-4 focus:ring-amber-500"
          >
            {countdown !== null && countdown > 0 ? (
              <span>⏳ Lancement automatique 4K/8K dans {countdown}s... ({autoPlayChannel.name})</span>
            ) : (
              <span>▶️ Lancer en plein écran 4K/8K ({autoPlayChannel.name})</span>
            )}
          </Link>
        )}
      </div>

      {/* Vue Favoris */}
      {tab === "favorites" && (
        <section className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <h2 className="text-xl font-bold text-white">Vos chaînes favorites ({favoriteChannels.length})</h2>
            <p className="text-xs sm:text-sm text-zinc-400">
              {countdown !== null && countdown > 0
                ? `⏳ Lancement automatique en cours... (${countdown}s)`
                : "Maintenez OK pendant 1 seconde sur une chaîne pour gérer vos favoris."}
            </p>
          </div>

          {favoriteChannels.length === 0 ? (
            <div className="rounded-2xl border border-zinc-800 bg-zinc-900/40 p-10 text-center space-y-4">
              <p className="text-base text-zinc-400">Aucun favori. Maintenez OK une seconde sur une chaîne pour l'ajouter.</p>
              <button
                onClick={() => selectTab("all")}
                className="rounded-xl bg-brand-600 px-6 py-3 text-sm font-semibold text-white hover:bg-brand-500 focus:outline-none focus:ring-4 focus:ring-brand-500"
              >
                Parcourir mes chaînes et maintenir ⭐ 1s
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6">
              {favoriteChannels.map((c) => (
                <div key={c.id} onClick={cancelTimer}>
                  <ChannelCard channel={c} isFavorite={favIds.includes(c.id)} />
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* Vue Mes chaînes (Aucun décompte activé) */}
      {tab === "all" && (
        <section className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <h2 className="text-xl font-bold text-white">Mes chaînes assignées</h2>
            <p className="text-xs sm:text-sm text-zinc-400">Maintenez OK une seconde pour ajouter ou retirer une chaîne des favoris.</p>
          </div>

          {items.length === 0 ? (
            <p className="rounded-xl border border-zinc-800 bg-zinc-900 p-8 text-base text-zinc-400 text-center">
              Aucune chaîne n'est disponible pour le moment. Contactez votre administrateur.
            </p>
          ) : (
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6">
              {items.map((c) => (
                <div key={c.id} onClick={cancelTimer}>
                  <ChannelCard channel={c} isFavorite={favIds.includes(c.id)} />
                </div>
              ))}
            </div>
          )}
        </section>
      )}
    </div>
  );
}
