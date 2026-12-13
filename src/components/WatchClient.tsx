"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import VideoPlayer from "./VideoPlayer";
import type { ChannelLite } from "@/lib/catalog";
import SmartImg from "./SmartImg";
import { imgSrc } from "@/lib/stream";
import { parseTvKeyEvent } from "@/lib/tvRemote";
import { VlcPlayer } from "@/lib/vlcNative";
import { Capacitor } from "@capacitor/core";

export default function WatchClient({
  url, title, kind, ext, prevId, nextId, backHref, isClient, subscriptionExpiresAt, channelCacheScope,
}: {
  url: string; title: string; kind: string; ext?: string; prevId: string | null; nextId: string | null; backHref: string;
  isClient: boolean; subscriptionExpiresAt: string | null; channelCacheScope: string;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const [channels, setChannels] = useState<ChannelLite[]>([]);
  const [showOverlay, setShowOverlay] = useState(false);
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [numBuffer, setNumBuffer] = useState("");
  const [osdMsg, setOsdMsg] = useState<string | null>(null);
  const [channelsLoading, setChannelsLoading] = useState(true);
  const [channelsError, setChannelsError] = useState<string | null>(null);
  const [playerRestartToken, setPlayerRestartToken] = useState(0);

  const timerRef = useRef<NodeJS.Timeout | null>(null);
  const osdTimerRef = useRef<NodeJS.Timeout | null>(null);
  const selectedChannelButtonRef = useRef<HTMLButtonElement | null>(null);
  const nativeTicketRefreshAttempted = useRef(false);
  const numBufferRef = useRef("");
  const channelsRequestRef = useRef<AbortController | null>(null);
  const channelCacheKey = `snot_channels_v1:${channelCacheScope}`;
  const favoritesCacheKey = `snot_favorites_v1:${channelCacheScope}`;

  const go = (id: string | null) => {
    if (!id) return;
    numBufferRef.current = "";
    setNumBuffer("");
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

  const loadChannels = useCallback(async () => {
    channelsRequestRef.current?.abort();
    const controller = new AbortController();
    channelsRequestRef.current = controller;
    let timedOut = false;
    let timeout = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, 12000);
    setChannelsLoading(true);
    setChannelsError(null);

    let cachedChannels: ChannelLite[] = [];
    try {
      const cached = JSON.parse(localStorage.getItem(channelCacheKey) ?? "null");
      if (Array.isArray(cached)) {
        cachedChannels = cached.filter((item): item is ChannelLite =>
          item && typeof item.id === "string" && typeof item.name === "string"
        );
        if (cachedChannels.length) setChannels(cachedChannels);
      }
    } catch (cause) {
      console.warn("Le cache local des chaînes est illisible.", cause);
    }

    try {
      const response = await fetch("/api/channels?page=1&limit=20000", {
        credentials: "same-origin",
        cache: "no-store",
        signal: controller.signal,
      });
      if (!response.ok) throw new Error(`Chargement des chaînes impossible (HTTP ${response.status}).`);
      const data: unknown = await response.json();
      const fetchedChannels = data && typeof data === "object" && "channels" in data
        && Array.isArray(data.channels)
        ? (data.channels as ChannelLite[]).filter((item) =>
          item && typeof item.id === "string" && typeof item.name === "string"
        )
        : null;
      if (!fetchedChannels) throw new Error("Le serveur a renvoyé une liste de chaînes invalide.");

      setChannels(fetchedChannels);
      setChannelsLoading(false);
      try {
        localStorage.setItem(channelCacheKey, JSON.stringify(fetchedChannels));
      } catch (cause) {
        console.warn("Impossible de sauvegarder le cache local des chaînes.", cause);
      }
      clearTimeout(timeout);
      timeout = setTimeout(() => controller.abort(), 8000);

      if (isClient) {
        try {
          const favoritesResponse = await fetch("/api/client/favorites", {
            credentials: "same-origin",
            cache: "no-store",
            signal: controller.signal,
          });
          if (!favoritesResponse.ok) throw new Error(`Favoris indisponibles (HTTP ${favoritesResponse.status}).`);
          const favorites: unknown = await favoritesResponse.json();
          if (!favorites || typeof favorites !== "object" || !("ids" in favorites)
            || !Array.isArray(favorites.ids)) {
            throw new Error("Réponse des favoris invalide.");
          }
          const favoriteIds = (favorites.ids as unknown[]).filter((id): id is string => typeof id === "string");
          try {
            localStorage.setItem(favoritesCacheKey, JSON.stringify({
              ids: favoriteIds,
              customized: favorites && "isCustomized" in favorites && favorites.isCustomized === true,
            }));
          } catch (cause) {
            console.warn("Impossible de sauvegarder les favoris localement.", cause);
          }
          const customized = "isCustomized" in favorites && favorites.isCustomized === true;
          setChannels(customized
            ? fetchedChannels.filter((channel) => favoriteIds.includes(channel.id))
            : fetchedChannels);
        } catch (cause) {
          if (!controller.signal.aborted) {
            console.warn("Impossible de charger les favoris; les chaînes disponibles sont conservées.", cause);
            try {
              const cachedFavorites = JSON.parse(localStorage.getItem(favoritesCacheKey) ?? "null");
              if (cachedFavorites && Array.isArray(cachedFavorites.ids) && cachedFavorites.customized === true) {
                const favoriteIds = cachedFavorites.ids.filter((id: unknown): id is string => typeof id === "string");
                setChannels(fetchedChannels.filter((channel) => favoriteIds.includes(channel.id)));
              }
            } catch (cacheError) {
              console.warn("Le cache local des favoris est illisible.", cacheError);
            }
          }
        }
      }
    } catch (cause) {
      if (channelsRequestRef.current !== controller) return;
      if (controller.signal.aborted) {
        setChannelsError(timedOut
          ? "Le chargement des chaînes a dépassé 12 secondes. Vérifiez la connexion puis réessayez."
          : "Le chargement des chaînes a été interrompu. Relancez la recherche.");
      } else {
        console.error("Échec du chargement des chaînes.", cause);
        setChannelsError(cause instanceof Error ? cause.message : "Impossible de charger les chaînes.");
      }
      if (cachedChannels.length) {
        setChannels(cachedChannels);
        setChannelsError("Serveur indisponible : affichage de la dernière liste enregistrée.");
      }
    } finally {
      clearTimeout(timeout);
      if (channelsRequestRef.current === controller) {
        channelsRequestRef.current = null;
        setChannelsLoading(false);
      }
    }
  }, [channelCacheKey, favoritesCacheKey, isClient]);

  useEffect(() => {
    void loadChannels();
    return () => {
      channelsRequestRef.current?.abort();
      channelsRequestRef.current = null;
    };
  }, [loadChannels]);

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
      channels: JSON.stringify(channels.map(({ id, name, logo, group }) => ({
        id,
        name,
        logo: logo ? new URL(imgSrc(logo) ?? logo, window.location.origin).toString() : undefined,
        group,
      }))),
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
    if (!Capacitor.isNativePlatform() || Capacitor.getPlatform() !== "android") return;
    const status = isClient
      ? subscriptionExpiresAt
        ? `Abonnement jusqu'au ${new Date(subscriptionExpiresAt).toLocaleDateString("fr-FR")}`
        : "Abonnement actif"
      : `Lecture : ${title}`;
    void VlcPlayer.setPlaybackStatus({ status }).catch((cause: unknown) => {
      console.error("Impossible de transmettre le statut de lecture à Android.", cause);
    });
  }, [isClient, subscriptionExpiresAt, title]);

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
      numBufferRef.current = "";
      setNumBuffer("");
      return;
    }
    const visibleChannel = channels[num - 1];
    if (visibleChannel) {
      showOsd(`📺 Chaîne #${num} : ${visibleChannel.name}`, 1200);
      numBufferRef.current = "";
      setNumBuffer("");
      go(visibleChannel.id);
      return;
    }
    showOsd(`⏳ Recherche chaîne #${num}...`, 2500);
    try {
      const res = await fetch(`/api/channels/jump?num=${num}`, { credentials: "same-origin", cache: "no-store" });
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
    numBufferRef.current = "";
    setNumBuffer("");
  }

  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      const action = parseTvKeyEvent(e);

      if (action.startsWith("NUM_")) {
        const digit = action.replace("NUM_", "");
        const next = `${numBufferRef.current}${digit}`.slice(0, 6);
        numBufferRef.current = next;
        setNumBuffer(next);
        setOsdMsg(`📺 Saisie chaîne : #${next}`);
        if (osdTimerRef.current) clearTimeout(osdTimerRef.current);
        osdTimerRef.current = setTimeout(() => setOsdMsg(null), 1800);
        if (timerRef.current) clearTimeout(timerRef.current);
        timerRef.current = setTimeout(() => void commitNumericInput(next), 700);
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
        showOsd(
          isClient
            ? subscriptionExpiresAt
              ? `Abonnement jusqu'au ${new Date(subscriptionExpiresAt).toLocaleDateString("fr-FR")}`
              : "Abonnement actif"
            : `📺 ${title}`,
          30000,
        );
        return;
      }
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      if (timerRef.current) clearTimeout(timerRef.current);
      if (osdTimerRef.current) clearTimeout(osdTimerRef.current);
    };
  }, [
    channels, showOverlay, selectedIndex, currentIndex, prevId, nextId, backHref, router,
    isClient, subscriptionExpiresAt, title,
  ]);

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
          restartToken={playerRestartToken}
          onNativePlaybackError={handleNativePlaybackError}
          onNativePlaybackClosed={handleNativePlaybackClosed}
        />
      </div>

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
              <div className="flex flex-col items-center gap-3 p-5 text-center text-zinc-300">
                <p>{channelsLoading ? "Chargement des chaînes…" : channelsError ?? "Aucune chaîne disponible."}</p>
                {!channelsLoading && (
                  <button
                    type="button"
                    onClick={() => void loadChannels()}
                    className="rounded-lg border border-brand-300/50 bg-brand-600 px-4 py-2 font-semibold text-white focus:outline-none focus:ring-4 focus:ring-brand-300"
                  >
                    Réessayer le chargement
                  </button>
                )}
              </div>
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
          {channelsError && (
            <p role="status" className="pt-2 text-xs text-amber-200">{channelsError}</p>
          )}
          <div className="mt-2 flex gap-2">
            <button
              type="button"
              onClick={() => void loadChannels()}
              disabled={channelsLoading}
              className="flex-1 rounded-lg border border-white/20 px-3 py-2 text-sm text-white disabled:opacity-50 focus:outline-none focus:ring-4 focus:ring-brand-300"
            >
              {channelsLoading ? "Chargement…" : "Actualiser"}
            </button>
            <button
              type="button"
              onClick={() => {
                if (Capacitor.isNativePlatform() && Capacitor.getPlatform() === "android") {
                  void VlcPlayer.boostPlayback().catch((cause: unknown) => {
                    console.error("Impossible de relancer le pipeline vidéo natif.", cause);
                    showOsd("Optimisation du lecteur impossible.", 3000);
                  });
                  showOsd("Optimisation du flux en cours…", 2500);
                } else {
                  setPlayerRestartToken((token) => token + 1);
                  showOsd("Nettoyage du buffer et relance du flux…", 2500);
                }
              }}
              className="flex-1 rounded-lg bg-brand-600 px-3 py-2 text-sm font-bold text-white focus:outline-none focus:ring-4 focus:ring-brand-300"
            >
              Optimiser le lecteur
            </button>
          </div>
        </aside>
      )}
    </div>
  );
}
