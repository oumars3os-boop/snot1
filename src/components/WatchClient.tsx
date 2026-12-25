"use client";

import { useEffect, useRef, useState, useCallback, useMemo } from "react";
import { useRouter } from "next/navigation";
import { Capacitor } from "@capacitor/core";
import VideoPlayer from "./VideoPlayer";
import VodPlayer from "./VodPlayer";
import { goBack } from "@/lib/navBack";
import NativeVlcPlayer, { canUseNativeVlc, type VlcChannel } from "./NativeVlcPlayer";
import type { ChannelLite } from "@/lib/catalog";
import SmartImg from "./SmartImg";
import { parseTvKeyEvent } from "@/lib/tvRemote";
import { SystemYouTube, isYouTubeUrl } from "@/lib/systemYouTube";

// Dernière liste reçue, par compte : affichée tout de suite au retour sur le lecteur.
const channelMemory = new Map<string, ChannelLite[]>();

export default function WatchClient({
  url, title, kind, ext, prevId, nextId, backHref, channelCacheScope,
}: {
  url: string; title: string; kind: string; ext?: string; prevId: string | null; nextId: string | null; backHref: string;
  isClient: boolean; subscriptionExpiresAt: string | null; channelCacheScope: string;
}) {
  const router = useRouter();
  const [channels, setChannels] = useState<ChannelLite[]>(() => channelMemory.get(channelCacheScope) ?? []);
  const [showOverlay, setShowOverlay] = useState(false);
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [osdMsg, setOsdMsg] = useState<string | null>(null);
  // "pending" : on décide côté client.
  // "vlc"     : application Android -> lecteur VLC/ExoPlayer. "web" : navigateur / embed.
  const [playerMode, setPlayerMode] = useState<"pending" | "vlc" | "web" | "youtube">("pending");

  const timerRef = useRef<NodeJS.Timeout | null>(null);
  const osdTimerRef = useRef<NodeJS.Timeout | null>(null);
  const selectedChannelButtonRef = useRef<HTMLButtonElement | null>(null);
  const numBufferRef = useRef("");
  // Application Android : la chaîne change sans quitter la page (le plein écran reste ouvert).
  const [tuned, setTuned] = useState<{ id: string; url: string } | null>(null);
  const tuneSeqRef = useRef(0);
  const [nativeFailed, setNativeFailed] = useState(false);
  // Film ou épisode : VLC seulement à la demande (format non lu par le lecteur intégré).
  const [vodNativeUrl, setVodNativeUrl] = useState<string | null>(null);
  const [vodId] = useState(() => {
    if (typeof window === "undefined") return "";
    try { return decodeURIComponent(window.location.pathname.split("/").pop() ?? ""); } catch { return ""; }
  });
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);

  const go = (id: string | null) => {
    if (!id) return;
    numBufferRef.current = "";
    setShowOverlay(false);
    if (playerMode === "vlc") {
      void tune(id);
      return;
    }
    router.push(`/watch/${encodeURIComponent(id)}`);
  };

  const encodedId = typeof window !== "undefined" ? window.location.pathname.split("/").pop() : "";
  let currentId = encodedId ?? "";
  try { currentId = encodedId ? decodeURIComponent(encodedId) : ""; } catch {}
  if (tuned) currentId = tuned.id;
  const currentIndex = channels.findIndex((channel) => channel.id === currentId);

  // L'URL de lecture est re-signée à chaque rendu serveur. On la fige pour la chaîne en cours.
  const stableUrlRef = useRef<{ key: string; url: string } | null>(null);
  const urlKey = [title, prevId, nextId, backHref, kind, ext].join("|");
  if (!stableUrlRef.current || stableUrlRef.current.key !== urlKey) {
    stableUrlRef.current = { key: urlKey, url };
  }
  const playUrl = tuned?.url ?? stableUrlRef.current.url;

  // Lecture bloquée : on essaie une autre version de la même chaîne (5 essais au plus).
  const altRef = useRef({ id: "", count: 0 });
  async function recover() {
    if (kind !== "live" || !currentId) return;
    if (altRef.current.id !== currentId) altRef.current = { id: currentId, count: 0 };
    if (altRef.current.count >= 5) return;
    const alt = ++altRef.current.count;
    const seq = ++tuneSeqRef.current;
    try {
      const res = await fetch(`/api/channels/${encodeURIComponent(currentId)}/preview?alt=${alt}`, { credentials: "same-origin", cache: "no-store" });
      if (!res.ok) return;
      const data = await res.json();
      if (seq === tuneSeqRef.current) setTuned({ id: currentId, url: data.url });
    } catch {}
  }

  async function tune(id: string) {
    const seq = ++tuneSeqRef.current;
    try {
      const res = await fetch(`/api/channels/${encodeURIComponent(id)}/preview`, { credentials: "same-origin", cache: "no-store" });
      if (!res.ok) throw new Error(String(res.status));
      const data = await res.json();
      if (seq !== tuneSeqRef.current) return;
      setTuned({ id, url: data.url });
    } catch {
      // Repli : ouverture classique de la page de la chaîne.
      if (seq === tuneSeqRef.current) router.push(`/watch/${encodeURIComponent(id)}`);
    }
  }

  const loadChannels = useCallback(async () => {
    if (kind !== "live") return; // inutile pendant un film
    try {
      const res = await fetch("/api/channels?page=1&limit=20000", { credentials: "same-origin", cache: "no-store" });
      if (res.ok) {
        const data = await res.json();
        if (data.channels && Array.isArray(data.channels)) {
          channelMemory.set(channelCacheScope, data.channels);
          setChannels(data.channels);
        }
      }
    } catch {}
  }, [kind, channelCacheScope]);

  useEffect(() => {
    void loadChannels();
  }, [loadChannels]);

  useEffect(() => {
    if (isYouTubeUrl(playUrl) && Capacitor.isNativePlatform()) {
      void SystemYouTube.launch({ url: playUrl }).catch(() => {
        setPlayerMode(canUseNativeVlc() ? "vlc" : "web");
      });
      // La vidéo est lue par l'application YouTube : aucun second lecteur ici.
      setPlayerMode("youtube");
    } else {
      setPlayerMode(canUseNativeVlc() ? "vlc" : "web");
    }
  }, [playUrl]);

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

  // La liste se ferme seule 3 secondes après la dernière action (touche, clic ou défilement).
  const [listActivity, setListActivity] = useState(0);
  useEffect(() => {
    if (!showOverlay) return;
    const timer = setTimeout(() => setShowOverlay(false), 3000);
    return () => clearTimeout(timer);
  }, [showOverlay, selectedIndex, listActivity]);

  useEffect(() => {
    if (currentIndex >= 0) setSelectedIndex(currentIndex);
  }, [currentIndex]);

  // La liste défile avec le sélecteur : la chaîne choisie reste toujours visible.
  useEffect(() => {
    if (showOverlay) selectedChannelButtonRef.current?.scrollIntoView({ block: "center" });
  }, [showOverlay, selectedIndex, channels]);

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
    // En mode natif, la télécommande est gérée uniquement par le lecteur plein écran.
    if (playerMode === "vlc" || kind !== "live") return; // films et séries : VodPlayer gère les touches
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
          goBack(router, backHref);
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
  }, [channels, showOverlay, selectedIndex, currentIndex, prevId, nextId, backHref, router, title, playerMode, kind]);

  if (kind !== "live") {
    return (
      <div className="fixed inset-0 z-50 h-screen w-screen overflow-hidden bg-black select-none">
        {!mounted ? null : vodNativeUrl ? (
          <NativeVlcPlayer
            url={vodNativeUrl}
            channels={[]}
            currentChannelId=""
            onClosed={() => setVodNativeUrl(null)}
            onChannelSelected={() => {}}
            onUnavailable={() => setVodNativeUrl(null)}
            onStalled={() => {}}
          />
        ) : (
          <VodPlayer
            id={vodId}
            url={stableUrlRef.current.url}
            title={title}
            onBack={() => goBack(router, backHref)}
            onNative={canUseNativeVlc() ? setVodNativeUrl : undefined}
          />
        )}
      </div>
    );
  }

  return (
    <div className="fixed inset-0 z-50 flex h-screen w-screen overflow-hidden bg-black select-none">
      <div className="absolute inset-0 h-full w-full">
        {nativeFailed ? (
          <p className="flex h-full items-center justify-center p-8 text-center text-lg text-white">
            Le lecteur plein écran n’a pas pu démarrer. Appuyez sur Retour puis réessayez.
          </p>
        ) : playerMode === "vlc" ? (
          <NativeVlcPlayer
            url={playUrl}
            channels={kind === "live" ? vlcChannels : []}
            currentChannelId={currentId}
            onClosed={() => goBack(router, backHref)}
            onChannelSelected={(id) => go(id)}
            onUnavailable={() => setNativeFailed(true)}
            onStalled={() => void recover()}
          />
        ) : playerMode === "web" ? (
          <VideoPlayer url={playUrl} hls={kind === "live"} onStalled={() => void recover()} />
        ) : (
          <div className="h-full w-full bg-black" />
        )}
      </div>

      {/* Bouton carré en bas de l'écran activé automatiquement */}
      {playerMode === "web" && <button
        onClick={() => setShowOverlay((prev) => !prev)}
        className="absolute bottom-5 right-5 z-[70] flex min-h-12 items-center justify-center gap-2 rounded-2xl border border-brand-400/60 bg-zinc-950/95 px-4 py-3 text-sm font-extrabold text-white shadow-2xl hover:bg-zinc-800 focus:outline-none focus:ring-4 focus:ring-brand-500"
        title="Liste des chaînes (Décodeur)"
      >
        📺 CHAÎNES
      </button>}

      {playerMode === "web" && osdMsg && (
        <div className="absolute top-8 left-8 z-50 rounded-2xl border border-brand-500/50 bg-zinc-950/90 px-6 py-4 text-lg font-bold text-white shadow-2xl backdrop-blur-md">
          {osdMsg}
        </div>
      )}

      {/* Liste des chaînes */}
      {playerMode === "web" && showOverlay && (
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
          <div onScroll={() => setListActivity((n) => n + 1)} className="flex-1 overflow-y-auto space-y-2 pr-1">
            {channels.map((c, idx) => {
              const isSelected = selectedIndex === idx;
              return (
                <button
                  key={c.id}
                  style={{ contentVisibility: "auto", containIntrinsicSize: "auto 54px" }}
                  ref={isSelected ? selectedChannelButtonRef : null}
                  onClick={() => {
                    setSelectedIndex(idx);
                    go(c.id);
                  }}
                  className={`group flex w-full items-center gap-3 rounded-xl border p-2.5 text-left transition focus:outline-none ${
                    isSelected ? "border-brand-300 bg-brand-600/40 ring-2 ring-inset ring-brand-300" : "border-zinc-800 bg-zinc-900 hover:border-brand-500"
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
