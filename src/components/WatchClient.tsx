"use client";

import { useEffect, useRef, useState, useCallback, useMemo } from "react";
import { useRouter } from "next/navigation";
import { Capacitor } from "@capacitor/core";
import VideoPlayer from "./VideoPlayer";
import NativeVlcPlayer, { canUseNativeVlc, type VlcChannel } from "./NativeVlcPlayer";
import type { ChannelLite } from "@/lib/catalog";
import SmartImg from "./SmartImg";
import { parseTvKeyEvent } from "@/lib/tvRemote";
import { SystemYouTube, isYouTubeUrl } from "@/lib/systemYouTube";

export default function WatchClient({
  url, title, kind, ext, prevId, nextId, backHref,
}: {
  url: string; title: string; kind: string; ext?: string; prevId: string | null; nextId: string | null; backHref: string;
  isClient: boolean; subscriptionExpiresAt: string | null; channelCacheScope: string;
}) {
  const router = useRouter();
  const [channels, setChannels] = useState<ChannelLite[]>([]);
  const [showOverlay, setShowOverlay] = useState(false);
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [osdMsg, setOsdMsg] = useState<string | null>(null);
  // "pending" : on décide côté client.
  // "vlc"     : application Android -> lecteur VLC/ExoPlayer. "web" : navigateur / embed.
  const [playerMode, setPlayerMode] = useState<"pending" | "vlc" | "web">("pending");

  const timerRef = useRef<NodeJS.Timeout | null>(null);
  const osdTimerRef = useRef<NodeJS.Timeout | null>(null);
  const selectedChannelButtonRef = useRef<HTMLButtonElement | null>(null);
  const numBufferRef = useRef("");

  const go = (id: string | null) => {
    if (!id) return;
    numBufferRef.current = "";
    setShowOverlay(false);
    router.push(`/watch/${encodeURIComponent(id)}`);
  };

  const encodedId = typeof window !== "undefined" ? window.location.pathname.split("/").pop() : "";
  let currentId = encodedId ?? "";
  try { currentId = encodedId ? decodeURIComponent(encodedId) : ""; } catch {}
  const currentIndex = channels.findIndex((channel) => channel.id === currentId);

  // L'URL de lecture est re-signée (donc différente) à chaque rendu serveur, par exemple lors d'un
  // router.refresh(). On la fige pour la chaîne en cours afin de ne jamais relancer la lecture.
  const stableUrlRef = useRef<{ key: string; url: string } | null>(null);
  const urlKey = [title, prevId, nextId, backHref, kind, ext].join("|");
  if (!stableUrlRef.current || stableUrlRef.current.key !== urlKey) {
    stableUrlRef.current = { key: urlKey, url };
  }
  const playUrl = stableUrlRef.current.url;

  const loadChannels = useCallback(async () => {
    try {
      const res = await fetch("/api/channels?page=1&limit=20000", { credentials: "same-origin", cache: "no-store" });
      if (res.ok) {
        const data = await res.json();
        if (data.channels && Array.isArray(data.channels)) {
          setChannels(data.channels);
        }
      }
    } catch {}
  }, []);

  useEffect(() => {
    void loadChannels();
  }, [loadChannels]);

  useEffect(() => {
    if (isYouTubeUrl(playUrl) && Capacitor.isNativePlatform()) {
      void SystemYouTube.launch({ url: playUrl }).catch(() => {
        setPlayerMode(canUseNativeVlc() ? "vlc" : "web");
      });
      setPlayerMode("web");
    } else {
      setPlayerMode(canUseNativeVlc() ? "vlc" : "web");
    }
  }, [playUrl]);

  async function launchInSystemYouTube() {
    if (Capacitor.isNativePlatform()) {
      try {
        await SystemYouTube.launch({ url: playUrl });
        showOsd("▶️ Lancement du flux sur l'application YouTube système...");
      } catch (err) {
        showOsd("⚠️ L'application YouTube système n'est pas disponible.");
      }
    } else {
      window.open(playUrl, "_blank");
    }
  }

  const vlcChannels = useMemo<VlcChannel[]>(
    () =>
      channels.map((c) => {
        const logo = c.logo ?? "";
        return {
          id: c.id,
          name: c.name,
          group: c.group ?? "",
          logo: logo.startsWith("/") && typeof window !== "undefined" ? `${window.location.origin}${logo}` : logo,
        };
      }),
    [channels],
  );

  useEffect(() => {
    if (currentIndex >= 0) setSelectedIndex(currentIndex);
  }, [currentIndex]);

  function showOsd(message: string, duration: number = 2500) {
    setOsdMsg(message);
    if (osdTimerRef.current) clearTimeout(osdTimerRef.current);
    osdTimerRef.current = setTimeout(() => setOsdMsg(null), duration);
  }

  function moveSelection(delta: number) {
    if (!channels.length) return;
    setSelectedIndex((index) => (index + delta + channels.length) % channels.length);
  }

  function zap(delta: number) {
    if (channels.length) {
      const base = currentIndex >= 0 ? currentIndex : selectedIndex;
      const nextIndex = (base + delta + channels.length) % channels.length;
      go(channels[nextIndex].id);
      return;
    }
    go(delta < 0 ? prevId : nextId);
  }

  async function commitNumericInput(digits: string) {
    const num = Number(digits);
    if (!Number.isFinite(num) || num < 1) return;
    const channel = channels[num - 1];
    if (channel) {
      showOsd(`📺 #${num} : ${channel.name}`);
      go(channel.id);
    } else {
      showOsd(`⚠️ Chaîne #${num} introuvable`);
    }
  }

  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      const action = parseTvKeyEvent(e);

      if (action.startsWith("NUM_")) {
        const digit = action.replace("NUM_", "");
        const next = `${numBufferRef.current}${digit}`.slice(0, 6);
        numBufferRef.current = next;
        showOsd(`📺 Canal : ${next}`);
        if (timerRef.current) clearTimeout(timerRef.current);
        timerRef.current = setTimeout(() => void commitNumericInput(next), 1200);
        return;
      }

      if (action === "BACK") {
        e.preventDefault();
        if (showOverlay) {
          setShowOverlay(false);
        } else {
          router.push(backHref);
        }
        return;
      }

      if (action === "CH_UP") {
        e.preventDefault();
        zap(1);
        return;
      }
      if (action === "CH_DOWN") {
        e.preventDefault();
        zap(-1);
        return;
      }

      if (action === "UP" || action === "DOWN") {
        e.preventDefault();
        if (!showOverlay) {
          setShowOverlay(true);
          setSelectedIndex(currentIndex >= 0 ? currentIndex : 0);
        } else {
          moveSelection(action === "UP" ? -1 : 1);
        }
        return;
      }

      if (action === "LEFT") {
        e.preventDefault();
        zap(-1);
        return;
      }

      if (action === "RIGHT") {
        e.preventDefault();
        zap(1);
        return;
      }

      if (action === "OK") {
        e.preventDefault();
        if (showOverlay && channels[selectedIndex]) {
          go(channels[selectedIndex].id);
        } else {
          setShowOverlay((prev) => !prev);
        }
        return;
      }

      if (action === "INFO") {
        e.preventDefault();
        showOsd(`📺 ${title}`, 3000);
        return;
      }
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, [channels, showOverlay, selectedIndex, currentIndex, prevId, nextId, backHref, router, title]);

  return (
    <div className="fixed inset-0 z-50 flex h-screen w-screen overflow-hidden bg-black select-none">
      <div className="absolute inset-0 h-full w-full">
        {playerMode === "vlc" ? (
          <NativeVlcPlayer
            url={playUrl}
            channels={vlcChannels}
            currentChannelId={currentId}
            onClosed={() => router.push(backHref)}
            onChannelSelected={(id) => go(id)}
            onUnavailable={() => setPlayerMode("web")}
          />
        ) : playerMode === "web" ? (
          <VideoPlayer url={playUrl} hls={kind === "live"} />
        ) : (
          <div className="h-full w-full bg-black" />
        )}
      </div>

      {/* Boutons d'action en bas de l'écran */}
      <div className="absolute bottom-5 right-5 z-[70] flex items-center gap-3">
        <button
          onClick={launchInSystemYouTube}
          className="flex min-h-12 items-center justify-center gap-2 rounded-2xl border border-red-500/60 bg-red-600/90 px-4 py-3 text-sm font-extrabold text-white shadow-2xl hover:bg-red-700 focus:outline-none focus:ring-4 focus:ring-red-400"
          title="Lancer cette chaîne vidéo avec le système YouTube"
        >
          ▶️ YOUTUBE
        </button>

        <button
          onClick={() => setShowOverlay((prev) => !prev)}
          className="flex min-h-12 items-center justify-center gap-2 rounded-2xl border border-brand-400/60 bg-zinc-950/95 px-4 py-3 text-sm font-extrabold text-white shadow-2xl hover:bg-zinc-800 focus:outline-none focus:ring-4 focus:ring-brand-500"
          title="Liste des chaînes (Décodeur)"
        >
          📺 CHAÎNES
        </button>
      </div>

      {osdMsg && (
        <div className="absolute top-8 left-8 z-50 rounded-2xl border border-brand-500/50 bg-zinc-950/90 px-6 py-4 text-lg font-bold text-white shadow-2xl backdrop-blur-md">
          {osdMsg}
        </div>
      )}

      {/* Liste des chaînes */}
      {showOverlay && (
        <div className="absolute inset-y-0 right-0 z-[60] flex w-[min(88vw,22rem)] flex-col border-l border-zinc-700 bg-zinc-950/98 p-4 shadow-2xl backdrop-blur-md transition-all">
          <div className="mb-4 flex items-center justify-between border-b border-zinc-800 pb-3">
            <h2 className="text-sm font-bold text-white">📺 Canaux ({channels.length})</h2>
            <button
              onClick={() => setShowOverlay(false)}
              className="rounded-lg bg-zinc-800 px-2.5 py-1 text-xs text-zinc-400 hover:bg-zinc-700"
            >
              ✕ Fermer
            </button>
          </div>

          <div className="mb-3 grid grid-cols-2 gap-2">
            <button onClick={() => zap(-1)} className="rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 text-xs font-bold text-white">▲ Chaîne précédente</button>
            <button onClick={() => zap(1)} className="rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 text-xs font-bold text-white">▼ Chaîne suivante</button>
          </div>
          <div className="flex-1 overflow-y-auto space-y-2 pr-1">
            {channels.map((c, idx) => {
              const isSelected = selectedIndex === idx;
              return (
                <button
                  key={c.id}
                  ref={isSelected ? selectedChannelButtonRef : null}
                  onClick={() => {
                    setSelectedIndex(idx);
                    go(c.id);
                  }}
                  className={`group flex w-full items-center gap-3 rounded-xl border p-2.5 text-left transition focus:outline-none ${
                    isSelected ? "border-brand-300 bg-brand-600/40 ring-2 ring-brand-300" : "border-zinc-800 bg-zinc-900 hover:border-brand-500"
                  }`}
                >
                  <span className="flex h-7 w-7 flex-shrink-0 items-center justify-center rounded-lg bg-zinc-950 text-xs font-bold text-brand-400">
                    #{idx + 1}
                  </span>
                  <div className="h-8 w-8 flex-shrink-0 overflow-hidden rounded bg-zinc-950 flex items-center justify-center">
                    <SmartImg src={c.logo || undefined} fallback={c.name.slice(0, 2).toUpperCase()} className="max-h-full max-w-full object-contain" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-xs font-semibold text-white group-hover:text-brand-300">{c.name}</p>
                    {c.group && <p className="truncate text-[10px] text-zinc-400">{c.group}</p>}
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
