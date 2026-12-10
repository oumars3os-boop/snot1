"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import VideoPlayer from "./VideoPlayer";
import type { ChannelLite } from "@/lib/catalog";
import SmartImg from "./SmartImg";
import { imgSrc } from "@/lib/stream";
import { openInVlc } from "@/lib/vlc";
import { parseTvKeyEvent, playInNativeBridgeIfAvailable } from "@/lib/tvRemote";

export default function WatchClient({
  url, title, kind, ext, prevId, nextId, backHref,
}: {
  url: string; title: string; kind: string; ext?: string; prevId: string | null; nextId: string | null; backHref: string;
}) {
  const router = useRouter();
  const [channels, setChannels] = useState<ChannelLite[]>([]);
  const [showOverlay, setShowOverlay] = useState(false);
  const [numBuffer, setNumBuffer] = useState("");
  const [osdMsg, setOsdMsg] = useState<string | null>(null);

  const timerRef = useRef<NodeJS.Timeout | null>(null);
  const hideOverlayTimerRef = useRef<NodeJS.Timeout | null>(null);

  const go = (id: string | null) => id && router.push(`/watch/${encodeURIComponent(id)}`);

  // Charger la liste des favoris pour le zapping D-Pad
  useEffect(() => {
    fetch("/api/channels?page=1&limit=300")
      .then((res) => res.json())
      .then((data) => {
        if (data.channels && data.channels.length > 0) {
          try {
            const favIds: string[] = JSON.parse(localStorage.getItem("snot_favs") || "[]");
            const favChannels = data.channels.filter((c: ChannelLite) => favIds.includes(c.id));
            setChannels(favChannels.length > 0 ? favChannels : data.channels);
          } catch {
            setChannels(data.channels);
          }
        }
      })
      .catch(() => {});
  }, []);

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

  function resetOverlayTimeout() {
    if (hideOverlayTimerRef.current) clearTimeout(hideOverlayTimerRef.current);
    hideOverlayTimerRef.current = setTimeout(() => setShowOverlay(false), 6000);
  }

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
    setOsdMsg(`⏳ Recherche chaîne #${num}...`);
    try {
      const res = await fetch(`/api/channels/jump?num=${num}`);
      const data = await res.json();
      if (res.ok && data.id) {
        setOsdMsg(`📺 Chaîne #${num} : ${data.name}`);
        setTimeout(() => setOsdMsg(null), 2500);
        go(data.id);
      } else {
        setOsdMsg(`⚠️ Chaîne #${num} introuvable`);
        setTimeout(() => setOsdMsg(null), 2500);
      }
    } catch {
      setOsdMsg(`⚠️ Erreur de liaison réseau`);
      setTimeout(() => setOsdMsg(null), 2500);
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

      if (action === "CH_UP" || action === "UP") {
        if (!showOverlay) {
          e.preventDefault();
          go(nextId);
        } else {
          resetOverlayTimeout();
        }
        return;
      }

      if (action === "CH_DOWN" || action === "DOWN") {
        if (!showOverlay) {
          e.preventDefault();
          go(prevId);
        } else {
          resetOverlayTimeout();
        }
        return;
      }

      if (action === "LEFT" || action === "RIGHT") {
        if (!showOverlay) {
          setShowOverlay(true);
          resetOverlayTimeout();
        } else {
          resetOverlayTimeout();
        }
        return;
      }

      if (action === "INFO") {
        setOsdMsg(`📺 ${title}`);
        setTimeout(() => setOsdMsg(null), 4000);
        return;
      }
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      if (timerRef.current) clearTimeout(timerRef.current);
      if (hideOverlayTimerRef.current) clearTimeout(hideOverlayTimerRef.current);
    };
  }, [channels, showOverlay, prevId, nextId, backHref, router]);

  function handleBack() {
    try {
      sessionStorage.setItem("snot_returned_menu", "true");
    } catch {
      // Ignorer
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex h-screen w-screen overflow-hidden bg-black select-none">
      {/* Vidéo plein écran total 100% image sans boutons tactiles */}
      <div className="absolute inset-0 h-full w-full">
        <VideoPlayer url={url} hls={kind === "live"} ext={ext} />
      </div>

      {/* Bouton rapide d'ouverture VLC */}
      <button
        onClick={async () => {
          try {
            const pathname = window.location.pathname;
            const m = pathname.match(/\/watch\/(.+)/);
            if (m && m[1]) {
              const watchId = decodeURIComponent(m[1]);
              const res = await fetch("/api/client/vlc-token");
              if (res.ok) {
                const data = await res.json();
                const host = window.location.host;
                const protocol = window.location.protocol;
                const vlcStreamUrl = `${protocol}//${host}/api/vlc/stream?token=${data.token}&id=${encodeURIComponent(watchId)}`;
                openInVlc(vlcStreamUrl, title);
              } else {
                window.open("https://www.videolan.org/vlc/", "_blank");
              }
            }
          } catch {
            window.open("https://www.videolan.org/vlc/", "_blank");
          }
        }}
        className="absolute top-4 left-4 z-40 flex items-center gap-2 rounded-xl bg-orange-600/80 border border-orange-500/80 px-4 py-2 text-xs font-bold text-white shadow-2xl hover:bg-orange-600 focus:outline-none focus:ring-4 focus:ring-orange-500"
        title="Ouvrir ce flux dans l'application VLC"
      >
        <span>📙 Ouvrir dans VLC</span>
      </button>

      {/* Message OSD Numérique (Saisie zapping) */}
      {osdMsg && (
        <div className="absolute top-8 left-8 z-50 rounded-2xl border border-brand-500/50 bg-zinc-950/90 px-6 py-4 text-lg font-bold text-white shadow-2xl backdrop-blur-md animate-bounce">
          {osdMsg}
        </div>
      )}

      {/* Tiroir / Overlay des chaînes favorites (Apparition sur D-Pad télécommande) */}
      {showOverlay && (
        <div className="absolute inset-y-0 right-0 z-45 flex w-80 flex-col border-l border-zinc-800 bg-zinc-950/95 p-4 shadow-2xl backdrop-blur-md transition-all">
          <div className="mb-4 flex items-center justify-between border-b border-zinc-800 pb-3">
            <h2 className="text-sm font-bold text-white">⭐ Liste des chaînes ({channels.length})</h2>
            <button
              onClick={() => setShowOverlay(false)}
              className="rounded-lg bg-zinc-800 px-2.5 py-1 text-xs text-zinc-400 hover:bg-zinc-700 focus:ring-2 focus:ring-brand-500"
            >
              ✕ Fermer
            </button>
          </div>

          <div className="flex-1 overflow-y-auto space-y-2 pr-1">
            {channels.length === 0 ? (
              <p className="p-4 text-xs text-zinc-400">Aucune chaîne disponible.</p>
            ) : (
              channels.map((c, idx) => (
                <button
                  key={c.id}
                  onClick={() => {
                    setShowOverlay(false);
                    go(c.id);
                  }}
                  className="group flex w-full items-center gap-3 rounded-xl border border-zinc-800 bg-zinc-900 p-2.5 text-left transition hover:border-brand-500 focus:outline-none focus:ring-4 focus:ring-brand-500 focus:bg-brand-600/30"
                >
                  <span className="flex h-7 w-7 flex-shrink-0 items-center justify-center rounded-lg bg-zinc-950 text-xs font-bold text-brand-400">
                    #{idx + 1}
                  </span>
                  <div className="h-8 w-8 flex-shrink-0 overflow-hidden rounded bg-zinc-950 flex items-center justify-center">
                    <SmartImg src={imgSrc(c.logo)} fallback={c.name.slice(0, 2).toUpperCase()} className="max-h-full max-w-full object-contain" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-xs font-semibold text-white group-hover:text-brand-300">{c.name}</p>
                    {c.group && <p className="truncate text-[10px] text-zinc-400">{c.group}</p>}
                  </div>
                </button>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}
