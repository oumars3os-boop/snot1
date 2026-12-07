"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import type { ChannelLite } from "@/lib/catalog";
import ChannelCard from "./ChannelCard";

export default function ClientChannelsView({ items }: { items: ChannelLite[] }) {
  const [tab, setTab] = useState<"favorites" | "all">("favorites");
  const [favIds, setFavIds] = useState<string[]>([]);
  const [lastWatchedId, setLastWatchedId] = useState<string | null>(null);

  useEffect(() => {
    try {
      const favs: string[] = JSON.parse(localStorage.getItem("snot_favs") || "[]");
      const last = localStorage.getItem("snot_last_watched");
      setFavIds(favs);
      setLastWatchedId(last);

      // Si l'utilisateur n'a pas encore de favoris, afficher toutes les chaînes par défaut
      if (favs.length === 0) {
        setTab("all");
      }
    } catch {
      setTab("all");
    }
  }, []);

  const favoriteChannels = items.filter((c) => favIds.includes(c.id));
  const autoPlayChannel = favoriteChannels.find((c) => c.id === lastWatchedId) || favoriteChannels[0] || items[0];

  return (
    <div className="space-y-6">
      {/* Barre de sélection Favoris / Toutes les chaînes */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between rounded-2xl border border-zinc-800 bg-zinc-900/60 p-4">
        <div className="flex gap-2">
          <button
            onClick={() => setTab("favorites")}
            className={
              "flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold transition " +
              (tab === "favorites" ? "bg-brand-600 text-white shadow-lg" : "border border-zinc-800 bg-zinc-950 text-zinc-400 hover:bg-zinc-900")
            }
          >
            ⭐ Mes favoris ({favoriteChannels.length})
          </button>
          <button
            onClick={() => setTab("all")}
            className={
              "flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold transition " +
              (tab === "all" ? "bg-brand-600 text-white shadow-lg" : "border border-zinc-800 bg-zinc-950 text-zinc-400 hover:bg-zinc-900")
            }
          >
            📺 Toutes les chaînes ({items.length})
          </button>
        </div>

        {autoPlayChannel && (
          <Link
            href={`/watch/${encodeURIComponent(autoPlayChannel.id)}`}
            className="flex items-center justify-center gap-2 rounded-xl bg-amber-500/20 border border-amber-500/40 px-4 py-2 text-xs font-bold text-amber-300 hover:bg-amber-500/30 transition animate-pulse"
          >
            ▶️ Lancement automatique 4K ({autoPlayChannel.name})
          </Link>
        )}
      </div>

      {/* Vue Favoris */}
      {tab === "favorites" && (
        <section className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-bold text-white">Vos chaînes favorites</h2>
            <p className="text-xs text-zinc-400">Cliquez sur ⭐ sur n'importe quelle chaîne pour l'ajouter à vos favoris.</p>
          </div>

          {favoriteChannels.length === 0 ? (
            <div className="rounded-2xl border border-zinc-800 bg-zinc-900/40 p-8 text-center space-y-3">
              <p className="text-sm text-zinc-400">Vous n'avez pas encore sélectionné de chaînes favorites.</p>
              <button
                onClick={() => setTab("all")}
                className="rounded-xl bg-brand-600 px-4 py-2 text-xs font-semibold text-white hover:bg-brand-500"
              >
                Parcourir toutes les chaînes
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
              {favoriteChannels.map((c) => (
                <ChannelCard key={c.id} channel={c} />
              ))}
            </div>
          )}
        </section>
      )}

      {/* Vue Toutes les chaînes */}
      {tab === "all" && (
        <section className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-bold text-white">Toutes les chaînes en direct</h2>
            <p className="text-xs text-zinc-400">Trie automatique par meilleure qualité UHD & chaînes françaises</p>
          </div>

          {items.length === 0 ? (
            <p className="rounded-xl border border-zinc-800 bg-zinc-900 p-6 text-sm text-zinc-400">
              Aucune chaîne disponible.
            </p>
          ) : (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
              {items.map((c) => (
                <ChannelCard key={c.id} channel={c} />
              ))}
            </div>
          )}
        </section>
      )}
    </div>
  );
}
