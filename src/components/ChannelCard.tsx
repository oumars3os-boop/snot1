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
      className="group relative flex flex-col gap-2 rounded-xl border border-zinc-800 bg-zinc-900 p-3 transition hover:border-brand-500 hover:bg-zinc-800/60"
    >
      <button
        onClick={toggleFav}
        title={isFav ? "Retirer des favoris" : "Ajouter aux favoris"}
        className="absolute right-2 top-2 z-10 flex h-8 w-8 items-center justify-center rounded-full bg-zinc-950/80 text-sm shadow-md transition hover:scale-110 hover:bg-zinc-900"
      >
        {isFav ? "⭐" : "☆"}
      </button>

      <div className="flex h-20 items-center justify-center overflow-hidden rounded-lg bg-zinc-950">
        <SmartImg src={imgSrc(channel.logo)} fallback={channel.name.slice(0, 2).toUpperCase()} className="max-h-full max-w-full object-contain" />
      </div>
      <div className="min-w-0">
        <p className="truncate text-sm font-medium">{channel.name}</p>
        {channel.group && <p className="truncate text-xs text-zinc-500">{channel.group}</p>}
      </div>
    </Link>
  );
}
