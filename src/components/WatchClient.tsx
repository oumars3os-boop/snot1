"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import VideoPlayer from "./VideoPlayer";
import type { ChannelLite } from "@/lib/catalog";
import SmartImg from "./SmartImg";
import { imgSrc } from "@/lib/stream";
import { parseTvKeyEvent } from "@/lib/tvRemote";
import { VlcPlayer } from "@/lib/vlcNative";
import { Capacitor } from "@capacitor/core";

export default function WatchClient({
  url, title, kind, ext, prevId, nextId, backHref, isClient, subscriptionExpiresAt,
}: {
  url: string; title: string; kind: string; ext?: string; prevId: string | null; nextId: string | null; backHref: string;
  isClient: boolean; subscriptionExpiresAt: string | null;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const [channels, setChannels] = useState<ChannelLite[]>([]);
  const [showOverlay, setShowOverlay] = useState(false);
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [numBuffer, setNumBuffer] = useState("");
  const [osdMsg, setOsdMsg] = useState<string | null>(null);

  const timerRef = useRef<NodeJS.Timeout | null>(null);
  const osdTimerRef = useRef<NodeJS.Timeout | null>(null);
  const selectedChannelButtonRef = useRef<HTMLButtonElement | null>(null);
  const nativeTicketRefreshAttempted = useRef(false);

  const go = (id: string | null) => {
    if (!id) return;
    setShowOverlay(false);
    router.push(`/watch/${encodeURIComponent(id)}`);
  };
  const encodedId = pathname.split("/").pop();
  let currentId = encodedId ?? "";
  try { currentId = encodedId ? decodeURIComponent(encodedId) : ""; } catch {}
  const currentIndex = channels.findIndex((channel) => channel.id === currentId);
  const visibleStart = Math.max(0, Math.min(selectedIndex - 7, channels.length - 15));
  const visibleChannels = channels.slice(visibleStart, visibleStart + 15);

  function showOsd(message: string, duration: number) {
    setOsdMsg(message);
    if (osdTimerRef.current) clearTimeout(osdTimerRef.current);
    osdTimerRef.current = setTimeout(() => setOsdMsg(null), duration);
  }

  function openChannelList() {
    setSelectedIndex(currentIndex >= 0 ? currentIndex : 0);
    setShowOverlay(true);
  }

  function moveSelection(delta: number) {
    if (!channels.length) return;
    setSelectedIndex((index) => (index + delta + channels.length) % channels.length);
  }

  function zap(delta: number) {
    if (channels.length) {
      const base = currentIndex >= 0 ? currentIndex : selectedIndex;
      go(channels[(base + delta + channels.length) % channels.length].id);
      return;
    }
    go(delta < 0 ? prevId : nextId);
  }

  // Charger la liste des favoris pour le zapping D-Pad
  useEffect(() => {
    Promise.all([fetch("/api/channels?page=1&limit=20000"), fetch("/api/client/favorites")])
      .then(async ([channelsRes, favoritesRes]) => {
        const [data, favorites] = await Promise.all([channelsRes.json(), favoritesRes.json()]);
        if (data.channels && data.channels.length > 0) {
          const favIds: string[] = Array.isArray(favorites.ids) ? favorites.ids : [];
          localStorage.setItem("snot_favs", JSON.stringify(favIds));
          const favChannels = data.channels.filter((c: ChannelLite) => favIds.includes(c.id));
          setChannels(favorites.isCustomized && favChannels.length > 0 ? favChannels : data.channels);
        }
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (!Capacitor.isNativePlatform() || Capacitor.getPlatform() !== "android") return;
    let cancelled = false;
    let removeListener: (() => void) | null = null;
    void VlcPlayer.addListener("channelSelected", ({ id }) => go(id))
      .then((listener) => {
        if (cancelled) {
          void listener.remove();
          return;
        }
        removeListener = () => { void listener.remove(); };
      })
      .catch((cause: unknown) => {
        console.error("Impossible d’écouter les sélections de chaînes Android.", cause);
      });
    return () => {
      cancelled = true;
      removeListener?.();
    };
  }, []);

  useEffect(() => {
    if (!Capacitor.isNativePlatform() || Capacitor.getPlatform() !== "android") return;
    if (!channels.length) return;
    void VlcPlayer.setChannels({
      channels: JSON.stringify(channels.map(({ id, name, group }) => ({ id, name, group }))),
    }).catch((cause: unknown) => {
      console.error("Impossible de transmettre les chaînes au lecteur Android.", cause);
    });
  }, [channels]);

  useEffect(() => {
    if (!Capacitor.isNativePlatform() || Capacitor.getPlatform() !== "android") return;
    void VlcPlayer.setCurrentChannel({ channelId: currentId }).catch((cause: unknown) => {
      console.error("Impossible de synchroniser la chaîne active avec Android.", cause);
    });
  }, [currentId]);

  useEffect(() => {
    nativeTicketRefreshAttempted.current = false;
  }, [pathname]);

  function handleNativePlaybackError() {
    if (nativeTicketRefreshAttempted.current) return;
    nativeTicketRefreshAttempted.current = true;
    router.refresh();
  }

  function handleNativePlaybackClosed() {
    handleBack();
    router.push(backHref);
  }

  // Mémoriser la dernière chaîne regardée
  useEffect(() => {
    try {
      const pathname = window.location.pathname;
      const m = pathname.match(/\/watch\/(.+)/);
      if (m && m[1]) {
        const watchId = decodeURIComponent(m[1]);
        localStorage.setItem("snot_last_watched", watchId);
      }
    } catch {
      // Ignorer
    }
  }, []);

  function extractDigit(e: KeyboardEvent): string | null {
    if (/^[0-9]$/.test(e.key)) return e.key;
    const codeMatch = e.code.match(/^(?:Digit|Numpad)([0-9])$/);
    if (codeMatch && codeMatch[1]) return codeMatch[1];
    const code = e.keyCode || e.which || 0;
    if (code >= 48 && code <= 57) return String(code - 48);
    if (code >= 96 && code <= 105) return String(code - 96);
    return null;
  }

  async function commitNumericInput(digits: string) {
    const num = Number(digits);
    if (!Number.isFinite(num) || num < 1) {
      setNumBuffer("");
      return;
    }
    showOsd(`⏳ Recherche chaîne #${num}...`, 2500);
    try {
      const res = await fetch(`/api/channels/jump?num=${num}`);
      const data = await res.json();
      if (res.ok && data.id) {
        showOsd(`📺 Chaîne #${num} : ${data.name}`, 2500);
        go(data.id);
      } else {
        showOsd(`⚠️ Chaîne #${num} introuvable`, 2500);
      }
    } catch {
      showOsd("⚠️ Erreur de liaison réseau", 2500);
    }
    setNumBuffer("");
  }

  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      const action = parseTvKeyEvent(e);

      if (action.startsWith("NUM_")) {
        const digit = action.replace("NUM_", "");
        setNumBuffer((prev) => {
          const next = prev + digit;
          if (/^[0-9]+$/.test(next)) {
            setOsdMsg(`📺 Saisie chaîne : #${next}`);
            if (osdTimerRef.current) clearTimeout(osdTimerRef.current);
            osdTimerRef.current = setTimeout(() => setOsdMsg(null), 1800);
            if (timerRef.current) clearTimeout(timerRef.current);
            timerRef.current = setTimeout(() => commitNumericInput(next), 1800);
          }
          return next;
        });
        return;
      }

      if (action === "BACK") {
        if (showOverlay) {
          e.preventDefault();
          setShowOverlay(false);
        } else {
          handleBack();
          router.push(backHref);
        }
        return;
      }

      if (action === "UP" || action === "DOWN") {
        e.preventDefault();
        if (!showOverlay) openChannelList();
        else moveSelection(action === "UP" ? -1 : 1);
        return;
      }

      if (action === "LEFT" || action === "CH_DOWN") {
        e.preventDefault();
        zap(-1);
        return;
      }

      if (action === "RIGHT" || action === "CH_UP") {
        e.preventDefault();
        zap(1);
        return;
      }

      if (action === "OK") {
        e.preventDefault();
        if (showOverlay && channels[selectedIndex]) go(channels[selectedIndex].id);
        else openChannelList();
        return;
      }

      if (action === "INFO") {
        showOsd(`📺 ${title}`, 4000);
        return;
      }
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      if (timerRef.current) clearTimeout(timerRef.current);
      if (osdTimerRef.current) clearTimeout(osdTimerRef.current);
    };
  }, [channels, showOverlay, selectedIndex, currentIndex, prevId, nextId, backHref, router]);

  function handleBack() {
    try {
      sessionStorage.setItem("snot_returned_menu", "true");
    } catch {
      // Ignorer
    }
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
  }

  useEffect(() => {
    const handleNativeBack = () => {
      if (showOverlay) {
        setShowOverlay(false);
      } else {
        handleBack();
        router.push(backHref);
      }
      return true;
    };
    const win = window as Window & { __handleBackPress?: () => boolean };
    win.__handleBackPress = handleNativeBack;
    return () => {
      if (win.__handleBackPress === handleNativeBack) delete win.__handleBackPress;
    };
  }, [showOverlay, backHref, router]);

  useEffect(() => {
    if (!showOverlay) return;
    const frame = window.requestAnimationFrame(() => {
      selectedChannelButtonRef.current?.scrollIntoView({ block: "center", inline: "nearest" });
      selectedChannelButtonRef.current?.focus({ preventScroll: true });
    });
    return () => window.cancelAnimationFrame(frame);
  }, [showOverlay, selectedIndex, visibleStart]);

  return (
    <div className="fixed inset-0 z-50 flex h-screen w-screen overflow-hidden bg-black select-none">
      {/* Vidéo plein écran total 100% image sans boutons tactiles */}
      <div className="absolute inset-0 h-full w-full">
        <VideoPlayer
          url={url}
          hls={kind === "live"}
          ext={ext}
          onNativePlaybackError={handleNativePlaybackError}
          onNativePlaybackClosed={handleNativePlaybackClosed}
        />
      </div>

      {isClient && (
        <div className="absolute right-4 top-4 z-40 rounded-xl border border-emerald-400/40 bg-black/70 px-3 py-2 text-xs font-semibold text-emerald-100 backdrop-blur">
          {subscriptionExpiresAt
            ? `Abonnement jusqu'au ${new Date(subscriptionExpiresAt).toLocaleDateString("fr-FR")}`
            : "Abonnement actif"}
        </div>
      )}

      {/* Message OSD Numérique (Saisie zapping) */}
      {osdMsg && (
        <div className="absolute top-8 left-8 z-50 rounded-2xl border border-brand-500/50 bg-zinc-950/90 px-6 py-4 text-lg font-bold text-white shadow-2xl backdrop-blur-md animate-bounce">
          {osdMsg}
        </div>
      )}

      {/* Sélecteur plein écran : haut/bas déplacent le focus, OK confirme. */}
      {showOverlay && (
        <aside className="fixed inset-y-4 right-4 z-[60] flex max-h-[calc(100dvh-32px)] w-[min(360px,35vw)] max-w-[calc(100vw-32px)] flex-col overflow-hidden rounded-2xl bg-[#D9000000] p-4 text-white shadow-2xl backdrop-blur-md">
          <div className="flex items-start justify-between gap-3 border-b border-white/15 pb-3">
            <div>
              <p className="text-xs font-bold uppercase tracking-widest text-brand-300">Télévision en direct</p>
              <h2 className="mt-1 text-lg font-black">Choisir une chaîne</h2>
            </div>
            <span className="text-right text-[10px] text-zinc-300">↑ ↓ Parcourir<br />OK Valider · Retour Fermer</span>
          </div>

          <div className="flex min-h-0 flex-1 flex-col gap-1 overflow-y-auto py-3">
            {channels.length === 0 ? (
              <p className="p-4 text-center text-zinc-400">Chargement des chaînes…</p>
            ) : (
              visibleChannels.map((c, offset) => {
                const idx = visibleStart + offset;
                const isSelected = selectedIndex === idx;
                return (
                <button
                  key={c.id}
                  ref={isSelected ? selectedChannelButtonRef : null}
                  onClick={() => {
                    setSelectedIndex(idx);
                    go(c.id);
                  }}
                  aria-selected={isSelected}
                  className={`flex w-full shrink-0 items-center gap-3 rounded-xl border px-3 py-3 text-left transition focus:outline-none ${
                    isSelected ? "border-brand-300 bg-brand-600/40 ring-2 ring-brand-300" : "border-transparent bg-black/35 hover:border-white/20"
                  }`}
                >
                  <span className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-lg bg-zinc-950 text-sm font-bold text-brand-300">
                    #{idx + 1}
                  </span>
                  <div className="flex h-10 w-10 flex-shrink-0 items-center justify-center overflow-hidden rounded bg-zinc-950">
                    <SmartImg src={imgSrc(c.logo)} fallback={c.name.slice(0, 2).toUpperCase()} className="max-h-full max-w-full object-contain" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-bold">{c.name}</p>
                    {c.group && <p className="truncate text-xs text-zinc-400">{c.group}</p>}
                  </div>
                  {isSelected && <span className="text-xs font-bold uppercase text-brand-200">Sélection</span>}
                </button>
                );
              })
            )}
          </div>
          <div className="flex items-center justify-between gap-3 border-t border-white/15 pt-3 text-xs">
            <p className="min-w-0 truncate text-zinc-200">
              {channels[selectedIndex] ? `${selectedIndex + 1} / ${channels.length} · ${channels[selectedIndex].name}` : "Aucune chaîne"}
            </p>
            <button onClick={() => setShowOverlay(false)} className="shrink-0 rounded-lg border border-white/20 px-3 py-2 text-zinc-100 hover:bg-white/10">Retour</button>
          </div>
        </aside>
      )}
    </div>
  );
}
