"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import VideoPlayer from "./VideoPlayer";
import type { ChannelLite } from "@/lib/catalog";
import SmartImg from "./SmartImg";
import { imgSrc } from "@/lib/stream";
import { parseTvKeyEvent } from "@/lib/tvRemote";

export default function WatchClient({
  url, title, kind, ext, prevId, nextId, backHref,
}: {
  url: string; title: string; kind: string; ext?: string; prevId: string | null; nextId: string | null; backHref: string;
  isClient: boolean; subscriptionExpiresAt: string | null; channelCacheScope: string;
}) {
  const router = useRouter();
  const [channels, setChannels] = useState<ChannelLite[]>([]);
  const [showOverlay, setShowOverlay] = useState(false);
  const [osdMsg, setOsdMsg] = useState<string | null>(null);

  const timerRef = useRef<NodeJS.Timeout | null>(null);
  const hideOverlayTimerRef = useRef<NodeJS.Timeout | null>(null);

  const go = (id: string | null) => id && router.push(`/watch/${encodeURIComponent(id)}`);

  useEffect(() => {
    fetch("/api/channels?page=1&limit=20000")
      .then((res) => res.json())
      .then((data) => {
        if (data.channels && data.channels.length > 0) {
          setChannels(data.channels);
        }
      })
      .catch(() => {});
  }, []);

  function resetOverlayTimeout() {
    if (hideOverlayTimerRef.current) clearTimeout(hideOverlayTimerRef.current);
    hideOverlayTimerRef.current = setTimeout(() => setShowOverlay(false), 5000);
  }

  async function commitNumericInput(digits: string) {
    const num = Number(digits);
    if (!Number.isFinite(num) || num < 1) return;
    const channel = channels[num - 1];
    if (channel) {
      setOsdMsg(`📺 #${num} : ${channel.name}`);
      setTimeout(() => setOsdMsg(null), 2500);
      go(channel.id);
    } else {
      setOsdMsg(`⚠️ Chaîne #${num} introuvable`);
      setTimeout(() => setOsdMsg(null), 2500);
    }
  }

  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      const action = parseTvKeyEvent(e);

      if (action.startsWith("NUM_")) {
        const digit = action.replace("NUM_", "");
        if (timerRef.current) clearTimeout(timerRef.current);
        timerRef.current = setTimeout(() => commitNumericInput(digit), 1200);
        setOsdMsg(`📺 Canal : ${digit}`);
        return;
      }

      if (action === "BACK") {
        if (showOverlay) {
          setShowOverlay(false);
        } else {
          router.push(backHref);
        }
        return;
      }

      if (action === "CH_UP" || action === "UP") {
        e.preventDefault();
        go(nextId);
        return;
      }

      if (action === "CH_DOWN" || action === "DOWN") {
        e.preventDefault();
        go(prevId);
        return;
      }

      if (action === "LEFT" || action === "RIGHT" || action === "OK") {
        e.preventDefault();
        setShowOverlay((prev) => !prev);
        resetOverlayTimeout();
        return;
      }

      if (action === "INFO") {
        setOsdMsg(`📺 ${title}`);
        setTimeout(() => setOsdMsg(null), 3000);
        return;
      }
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      if (timerRef.current) clearTimeout(timerRef.current);
      if (hideOverlayTimerRef.current) clearTimeout(hideOverlayTimerRef.current);
    };
  }, [channels, showOverlay, prevId, nextId, backHref, router, title]);

  return (
    <div className="fixed inset-0 z-50 flex h-screen w-screen overflow-hidden bg-black select-none">
      <div className="absolute inset-0 h-full w-full">
        <VideoPlayer url={url} hls={kind === "live"} />
      </div>

      {/* Petit bouton carré en bas de l'écran (Décodeur TV OSD) activé automatiquement */}
      <button
        onClick={() => setShowOverlay((prev) => !prev)}
        className="absolute bottom-4 left-4 z-50 flex h-12 w-12 items-center justify-center rounded-2xl bg-zinc-900/90 border border-zinc-700 text-white shadow-2xl hover:bg-zinc-800 focus:outline-none focus:ring-4 focus:ring-brand-500 transition animate-pulse"
        title="Liste des chaînes (Décodeur)"
      >
        📺
      </button>

      {osdMsg && (
        <div className="absolute top-8 left-8 z-50 rounded-2xl border border-brand-500/50 bg-zinc-950/90 px-6 py-4 text-lg font-bold text-white shadow-2xl backdrop-blur-md">
          {osdMsg}
        </div>
      )}

      {showOverlay && (
        <div className="absolute inset-y-0 right-0 z-45 flex w-80 flex-col border-l border-zinc-800 bg-zinc-950/95 p-4 shadow-2xl backdrop-blur-md transition-all">
          <div className="mb-4 flex items-center justify-between border-b border-zinc-800 pb-3">
            <h2 className="text-sm font-bold text-white">📺 Canaux ({channels.length})</h2>
            <button
              onClick={() => setShowOverlay(false)}
              className="rounded-lg bg-zinc-800 px-2.5 py-1 text-xs text-zinc-400 hover:bg-zinc-700"
            >
              ✕ Fermer
            </button>
          </div>

          <div className="flex-1 overflow-y-auto space-y-2 pr-1">
            {channels.map((c, idx) => (
              <button
                key={c.id}
                onClick={() => go(c.id)}
                className="group flex w-full items-center gap-3 rounded-xl border border-zinc-800 bg-zinc-900 p-2.5 text-left transition hover:border-brand-500 focus:outline-none focus:ring-4 focus:ring-brand-500"
              >
                <span className="flex h-7 w-7 flex-shrink-0 items-center justify-center rounded-lg bg-zinc-950 text-xs font-bold text-brand-400">
                  #{idx + 1}
                </span>
                <div className="h-8 w-8 flex-shrink-0 overflow-hidden rounded bg-zinc-950 flex items-center justify-center">
                  <SmartImg src={imgSrc(c.logo)} fallback={c.name.slice(0, 2).toUpperCase()} className="max-h-full max-w-full object-contain" />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-xs font-semibold text-white group-hover:text-brand-300">{c.name}</p>
                </div>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
