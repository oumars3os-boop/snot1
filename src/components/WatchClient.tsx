"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import VideoPlayer from "./VideoPlayer";
import type { ChannelLite } from "@/lib/catalog";
import SmartImg from "./SmartImg";
import { imgSrc } from "@/lib/stream";

export default function WatchClient({
  url, title, kind, ext, prevId, nextId, backHref,
}: {
  url: string; title: string; kind: string; ext?: string; prevId: string | null; nextId: string | null; backHref: string;
}) {
  const router = useRouter();
  const [channels, setChannels] = useState<ChannelLite[]>([]);
  const [showOverlay, setShowOverlay] = useState(false);
  const [showControls, setShowControls] = useState(false);
  const [numBuffer, setNumBuffer] = useState("");
  const [osdMsg, setOsdMsg] = useState<string | null>(null);

  const timerRef = useRef<NodeJS.Timeout | null>(null);
  const hideOverlayTimerRef = useRef<NodeJS.Timeout | null>(null);
  const controlsTimerRef = useRef<NodeJS.Timeout | null>(null);

  const go = (id: string | null) => id && router.push(`/watch/${encodeURIComponent(id)}`);

  // Charger la liste des favoris pour l'overlay D-Pad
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

  function triggerControls() {
    setShowControls(true);
    if (controlsTimerRef.current) clearTimeout(controlsTimerRef.current);
    controlsTimerRef.current = setTimeout(() => setShowControls(false), 4000);
  }

  function resetOverlayTimeout() {
    if (hideOverlayTimerRef.current) clearTimeout(hideOverlayTimerRef.current);
    hideOverlayTimerRef.current = setTimeout(() => setShowOverlay(false), 6000);
  }

  // Extraire un chiffre 0-9 de manière robuste (évite tout "Unidentified" ou code technique)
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
      triggerControls();

      // 1. Extraction sécurisée des chiffres 0-9 (bloque tout code technique ou Unidentified)
      const digit = extractDigit(e);
      if (digit !== null) {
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

      // 2. Touche Retour / Suppr (Backspace / Delete) pour effacer le dernier chiffre saisi
      if (e.key === "Backspace" || e.key === "Delete") {
        setNumBuffer((prev) => {
          if (prev.length <= 1) {
            setOsdMsg(null);
            if (timerRef.current) clearTimeout(timerRef.current);
            return "";
          }
          const next = prev.slice(0, -1);
          if (/^[0-9]+$/.test(next)) {
            setOsdMsg(`📺 Saisie chaîne : #${next}`);
            if (timerRef.current) clearTimeout(timerRef.current);
            timerRef.current = setTimeout(() => commitNumericInput(next), 1800);
          }
          return next;
        });
        return;
      }

      if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(e.key)) {
        if (!showOverlay) {
          setShowOverlay(true);
          resetOverlayTimeout();
        } else {
          resetOverlayTimeout();
        }
      }

      if (["Escape", "GoBack"].includes(e.key)) {
        if (showOverlay) {
          e.preventDefault();
          setShowOverlay(false);
        } else if (e.key === "Escape") {
          handleBack();
          router.push(backHref);
        }
      }

      if (e.key === "PageUp" || e.key === "ChannelUp") {
        e.preventDefault();
        go(nextId);
      }
      if (e.key === "PageDown" || e.key === "ChannelDown") {
        e.preventDefault();
        go(prevId);
      }
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      if (timerRef.current) clearTimeout(timerRef.current);
      if (hideOverlayTimerRef.current) clearTimeout(hideOverlayTimerRef.current);
      if (controlsTimerRef.current) clearTimeout(controlsTimerRef.current);
    };
  }, [channels, showOverlay, prevId, nextId, backHref, router]);

  function handleBack() {
    try {
      sessionStorage.setItem("snot_returned_menu", "true");
    } catch {
      // Ignorer
    }
  }

  const btn = "rounded-xl border border-zinc-700 bg-zinc-900/80 px-4 py-2.5 text-sm font-medium text-white disabled:opacity-40 hover:bg-zinc-800 focus:outline-none focus:ring-4 focus:ring-brand-500 transition";

  return (
    <div
      onMouseMove={triggerControls}
      onClick={triggerControls}
      className="fixed inset-0 z-50 flex h-screen w-screen overflow-hidden bg-black select-none"
    >
      <div className="absolute inset-0 h-full w-full">
        <VideoPlayer url={url} hls={kind === "live"} ext={ext} />
      </div>

      {osdMsg && (
        <div className="absolute top-8 left-8 z-50 rounded-2xl border border-brand-500/50 bg-zinc-950/90 px-6 py-4 text-lg font-bold text-white shadow-2xl backdrop-blur-md animate-bounce">
          {osdMsg}
        </div>
      )}

      {showOverlay && (
        <div className="absolute inset-y-0 right-0 z-45 flex w-80 flex-col border-l border-zinc-800 bg-zinc-950/95 p-4 shadow-2xl backdrop-blur-md transition-all">
          <div className="mb-4 flex items-center justify-between border-b border-zinc-800 pb-3">
            <h2 className="text-sm font-bold text-white">⭐ Chaînes Favorites ({channels.length})</h2>
            <button
              onClick={() => setShowOverlay(false)}
              className="rounded-lg bg-zinc-800 px-2.5 py-1 text-xs text-zinc-400 hover:bg-zinc-700 focus:ring-2 focus:ring-brand-500"
            >
              ✕ Fermer
            </button>
          </div>

          <div className="flex-1 overflow-y-auto space-y-2 pr-1">
            {channels.length === 0 ? (
              <p className="p-4 text-xs text-zinc-400">Aucune chaîne favorite disponible.</p>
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

      {showControls && (
        <div className="absolute inset-x-0 bottom-0 z-40 bg-gradient-to-t from-black/90 via-black/50 to-transparent p-6 transition-opacity duration-300">
          <div className="mx-auto flex max-w-6xl items-center justify-between gap-4">
            <h1 className="min-w-0 flex-1 truncate text-xl font-bold text-white drop-shadow-md">{title}</h1>
            <div className="flex items-center gap-3">
              <Link
                href={backHref}
                onClick={handleBack}
                className="rounded-xl bg-brand-600 px-5 py-2.5 text-sm font-semibold text-white shadow-lg hover:bg-brand-500 focus:outline-none focus:ring-4 focus:ring-brand-400 transition"
              >
                ← Retour au menu
              </Link>
              {kind === "live" && (
                <>
                  <button
                    onClick={() => setShowOverlay((v) => !v)}
                    className="rounded-xl border border-brand-600/50 bg-brand-950/60 px-4 py-2.5 text-sm font-semibold text-brand-300 shadow-lg hover:bg-brand-900/80 focus:outline-none focus:ring-4 focus:ring-brand-500 transition"
                  >
                    ⭐ Liste Favoris ({channels.length})
                  </button>
                  <button disabled={!prevId} onClick={() => go(prevId)} className={btn}>
                    Précédente
                  </button>
                  <button disabled={!nextId} onClick={() => go(nextId)} className={btn}>
                    Suivante
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
