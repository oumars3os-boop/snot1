"use client";

import { useState, useRef, useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Capacitor } from "@capacitor/core";
import type { ChannelLite } from "@/lib/catalog";
import { parseTvKeyEvent } from "@/lib/tvRemote";
import SmartImg from "./SmartImg";

export default function ChannelCard({ channel, isFavorite = true }: { channel: ChannelLite; isFavorite?: boolean }) {
  const router = useRouter();
  const [isFav, setIsFav] = useState(isFavorite);
  const [holdProgress, setHoldProgress] = useState(0);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  const progressIntervalRef = useRef<NodeJS.Timeout | null>(null);
  const isLongPressRef = useRef(false);
  const startTimeRef = useRef(0);

  useEffect(() => () => {
    if (progressIntervalRef.current) clearInterval(progressIntervalRef.current);
  }, []);

  async function executeToggleFav() {
    try {
      if (navigator.vibrate) navigator.vibrate(50);

      const res = await fetch("/api/client/favorites", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ channelId: channel.id }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || "Impossible de modifier le favori.");
      }

      const data = await res.json();
      setIsFav(data.isFav);
      const msg = data.isFav ? "Ajouté aux favoris ⭐" : "Retiré des favoris";
      setToastMsg(msg);
      setTimeout(() => setToastMsg(null), 2500);

      localStorage.setItem("snot_favs", JSON.stringify(data.ids || []));
      window.dispatchEvent(new CustomEvent("snot_favs_updated", { detail: data.ids || [] }));
    } catch (error) {
      console.error("Impossible de mettre à jour les favoris.", error);
      setToastMsg(error instanceof Error ? error.message : "Impossible de modifier le favori");
      setTimeout(() => setToastMsg(null), 2500);
    }
  }

  function startHold() {
    stopHold();
    isLongPressRef.current = false;
    startTimeRef.current = Date.now();
    setHoldProgress(0);

    const DURATION = 1000;
    const INTERVAL = 40;

    progressIntervalRef.current = setInterval(() => {
      const elapsed = Date.now() - startTimeRef.current;
      const pct = Math.min(100, (elapsed / DURATION) * 100);
      setHoldProgress(pct);

      if (elapsed >= DURATION) {
        stopHold();
        isLongPressRef.current = true;
        void executeToggleFav();
      }
    }, INTERVAL);
  }

  function stopHold() {
    if (progressIntervalRef.current) {
      clearInterval(progressIntervalRef.current);
      progressIntervalRef.current = null;
    }
    setHoldProgress(0);
  }

  function handleClick(e: React.MouseEvent) {
    if (isLongPressRef.current) {
      e.preventDefault();
      e.stopPropagation();
      isLongPressRef.current = false;
      return;
    }
  }

  return (
    <div className="relative">
      {toastMsg && (
        <div className="absolute -top-10 left-1/2 -translate-x-1/2 z-50 rounded-xl bg-zinc-900 border border-brand-500/80 px-3 py-1 text-xs font-bold text-white shadow-2xl animate-bounce whitespace-nowrap">
          {toastMsg}
        </div>
      )}

      <Link
        href={`/watch/${encodeURIComponent(channel.id)}`}
        onClick={handleClick}
        onMouseDown={startHold}
        onMouseUp={stopHold}
        onMouseLeave={stopHold}
        onTouchStart={startHold}
        onTouchEnd={stopHold}
        onContextMenu={(e) => e.preventDefault()}
        data-tv-channel-card="true"
        className="group relative flex flex-col rounded-xl border border-zinc-800 bg-zinc-900/90 p-2 transition-all duration-200 hover:border-brand-500 hover:bg-zinc-800/80 focus:outline-none focus:ring-4 focus:ring-brand-500 focus:border-brand-500 focus:scale-105 select-none overflow-hidden"
      >
        <div
          title="Maintenir 1 seconde pour cocher/décocher les favoris"
          className="absolute right-1.5 top-1.5 z-10 flex h-7 w-7 items-center justify-center rounded-full bg-zinc-950/95 text-sm focus:outline-none"
        >
          {holdProgress > 0 && (
            <svg className="absolute inset-0 h-full w-full -rotate-90" viewBox="0 0 36 36">
              <path
                className="text-zinc-800"
                strokeWidth="4"
                stroke="currentColor"
                fill="none"
                d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831"
              />
              <path
                className="text-brand-500 transition-all duration-75"
                strokeDasharray={`${holdProgress}, 100`}
                strokeWidth="4"
                strokeLinecap="round"
                stroke="currentColor"
                fill="none"
                d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831"
              />
            </svg>
          )}
          <span className="relative z-10">{isFav ? "⭐" : "☆"}</span>
        </div>

        <div className="flex h-14 items-center justify-center overflow-hidden rounded-lg bg-zinc-950 p-1 my-1.5">
          <SmartImg src={channel.logo || undefined} fallback={channel.name.slice(0, 2).toUpperCase()} className="max-h-full max-w-full object-contain" />
        </div>

        <div className="min-w-0 space-y-0.5">
          <p className="truncate text-xs font-bold text-white group-hover:text-brand-300">{channel.name}</p>
          {channel.group && <p className="truncate text-[10px] text-zinc-400">{channel.group}</p>}
        </div>

      </Link>
    </div>
  );
}
