"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import type { ChannelLite } from "@/lib/catalog";
import { imgSrc } from "@/lib/stream";
import SmartImg from "./SmartImg";

export default function ChannelCard({ channel }: { channel: ChannelLite }) {
  const [isFav, setIsFav] = useState(false);

  function syncFavState() {
    try {
      const favs: string[] = JSON.parse(localStorage.getItem("snot_favs") || "[]");
      setIsFav(favs.includes(channel.id));
    } catch {
      setIsFav(false);
    }
  }

  useEffect(() => {
    syncFavState();
    const handleUpdate = () => syncFavState();
    window.addEventListener("snot_favs_updated", handleUpdate);
    return () => window.removeEventListener("snot_favs_updated", handleUpdate);
  }, [channel.id]);

  function toggleFav(e: React.MouseEvent) {
    e.preventDefault();
    e.stopPropagation();
    try {
      const favs: string[] = JSON.parse(localStorage.getItem("snot_favs") || "[]");
      let next: string[];
      if (favs.includes(channel.id)) {
        next = favs.filter((id) => id !== channel.id);
        setIsFav(false);
      } else {
        next = [...favs, channel.id];
        setIsFav(true);
      }
      localStorage.setItem("snot_favs", JSON.stringify(next));
      window.dispatchEvent(new CustomEvent("snot_favs_updated", { detail: next }));
    } catch {
      // Ignorer
    }
  }

  return (
    <Link
      href={`/watch/${encodeURIComponent(channel.id)}`}
      className="group relative flex flex-col gap-2 rounded-2xl border border-zinc-800 bg-zinc-900/90 p-4 transition-all duration-200 hover:border-brand-500 hover:bg-zinc-800/80 hover:scale-[1.02] focus:outline-none focus:ring-4 focus:ring-brand-500 focus:border-brand-500 focus:scale-105 shadow-xl"
    >
      <button
        onClick={toggleFav}
        title={isFav ? "Retirer des favoris" : "Ajouter aux favoris"}
        className="absolute right-3 top-3 z-10 flex h-9 w-9 items-center justify-center rounded-full bg-zinc-950/95 text-base shadow-lg transition hover:scale-110 hover:bg-zinc-900 focus:outline-none focus:ring-2 focus:ring-brand-500"
      >
        {isFav ? "⭐" : "☆"}
      </button>

      <div className="flex h-24 items-center justify-center overflow-hidden rounded-xl bg-zinc-950 p-2">
        <SmartImg src={imgSrc(channel.logo)} fallback={channel.name.slice(0, 2).toUpperCase()} className="max-h-full max-w-full object-contain" />
      </div>
      <div className="min-w-0 space-y-0.5">
        <p className="truncate text-sm sm:text-base font-bold text-white group-hover:text-brand-300">{channel.name}</p>
        {channel.group && <p className="truncate text-xs text-zinc-400">{channel.group}</p>}
      </div>
    </Link>
  );
}
