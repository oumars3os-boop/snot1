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
  const [numBuffer, setNumBuffer] = useState("");
  const [osdMsg, setOsdMsg] = useState<string | null>(null);

  const timerRef = useRef<NodeJS.Timeout | null>(null);
  const hideOverlayTimerRef = useRef<NodeJS.Timeout | null>(null);

  const go = (id: string | null) => id && router.push(`/watch/${encodeURIComponent(id)}`);

  // Charger la liste des chaînes pour le zapping numérique et le tiroir TV
  useEffect(() => {
    fetch("/api/channels?page=1&limit=200")
      .then((res) => res.json())
      .then((data) => {
        if (data.channels) setChannels(data.channels);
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

  // Masquer le tiroir après 5 secondes d'inactivité
  function resetOverlayTimeout() {
    if (hideOverlayTimerRef.current) clearTimeout(hideOverlayTimerRef.current);
    hideOverlayTimerRef.current = setTimeout(() => setShowOverlay(false), 5000);
  }

  // Traiter la saisie numérique (Zapping 0-9)
  function commitNumericInput(digits: string) {
    const idx = Number(digits) - 1;
    if (idx >= 0 && idx < channels.length) {
      const target = channels[idx];
      setOsdMsg(`📺 Chaîne #${digits} : ${target.name}`);
      setTimeout(() => setOsdMsg(null), 2500);
      go(target.id);
    } else {
      setOsdMsg(`⚠️ Chaîne #${digits} non disponible`);
      setTimeout(() => setOsdMsg(null), 2500);
    }
    setNumBuffer("");
  }

  // Écouteur d'événements Télécommande Android TV (D-Pad, Chiffres, Touche Retour)
  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      // 1. Touches numériques 0-9 et Numpad 0-9
      if (/^(Digit[0-9]|Numpad[0-9])$/.test(e.code) || /^[0-9]$/.test(e.key)) {
        const digit = e.key;
        setNumBuffer((prev) => {
          const next = prev + digit;
          setOsdMsg(`📺 Saisie chaîne : #${next}`);
          if (timerRef.current) clearTimeout(timerRef.current);
          timerRef.current = setTimeout(() => commitNumericInput(next), 1800);
          return next;
        });
        return;
      }

      // 2. Boutons de direction D-Pad (Flèches) -> Ouvre l'overlay des chaînes
      if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(e.key)) {
        if (!showOverlay) {
          setShowOverlay(true);
          resetOverlayTimeout();
        } else {
          resetOverlayTimeout();
        }
      }

      // 3. Touche Retour (Escape, Backspace, BrowserBack)
      if (["Escape", "Backspace", "GoBack"].includes(e.key)) {
        if (showOverlay) {
          e.preventDefault();
          setShowOverlay(false);
        } else if (e.key === "Escape") {
          handleBack();
          router.push(backHref);
        }
      }

      // 4. Touche Zapping Suivant / Précédent (PageUp / PageDown / ChannelUp / ChannelDown)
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
    };
  }, [channels, showOverlay, prevId, nextId, backHref, router]);

  function handleBack() {
    try {
      sessionStorage.setItem("snot_returned_menu", "true");
    } catch {
      // Ignorer
    }
  }

  const btn = "rounded-lg border border-zinc-800 px-4 py-2 text-sm font-medium disabled:opacity-40 hover:bg-zinc-900 focus:outline-none focus:ring-4 focus:ring-brand-500 focus:bg-brand-600 focus:text-white transition";

  return (
    <div className="relative min-h-[80vh]">
      {/* Lecteur Vidéo */}
      <VideoPlayer url={url} hls={kind === "live"} ext={ext} />

      {/* Message OSD (Affichage des numéros de chaîne et avertissements télécommande) */}
      {osdMsg && (
        <div className="absolute top-6 left-6 z-50 rounded-2xl border border-brand-500/50 bg-zinc-950/90 px-6 py-4 text-base font-bold text-white shadow-2xl backdrop-blur-md animate-bounce">
          {osdMsg}
        </div>
      )}

      {/* Overlay / Tiroir des chaînes en direct (Apparition via Flèches D-Pad Télécommande) */}
      {showOverlay && (
        <div className="absolute inset-y-0 right-0 z-40 flex w-80 flex-col border-l border-zinc-800 bg-zinc-950/95 p-4 shadow-2xl backdrop-blur-md transition-all">
          <div className="mb-4 flex items-center justify-between border-b border-zinc-800 pb-3">
            <h2 className="text-sm font-bold text-white">📺 Liste des chaînes (D-Pad)</h2>
            <button
              onClick={() => setShowOverlay(false)}
              className="rounded-lg bg-zinc-800 px-2 py-1 text-xs text-zinc-400 hover:bg-zinc-700 focus:ring-2 focus:ring-brand-500"
            >
              ✕ Fermer
            </button>
          </div>

          <div className="flex-1 overflow-y-auto space-y-2 pr-1">
            {channels.map((c, idx) => (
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
            ))}
          </div>
        </div>
      )}

      {/* Barre d'actions et de zapping sous le lecteur */}
      <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
        <h1 className="min-w-0 flex-1 truncate text-lg font-semibold">{title}</h1>
        <div className="flex gap-2">
          <Link
            href={backHref}
            onClick={handleBack}
            className="rounded-lg bg-brand-600 px-4 py-2 text-sm font-semibold text-white hover:bg-brand-500 focus:outline-none focus:ring-4 focus:ring-brand-400"
          >
            ← Retour au menu
          </Link>
          {kind === "live" && (
            <>
              <button
                onClick={() => setShowOverlay((v) => !v)}
                className="rounded-lg border border-brand-600/50 bg-brand-950/40 px-3 py-2 text-sm font-semibold text-brand-300 hover:bg-brand-900/60 focus:outline-none focus:ring-4 focus:ring-brand-500"
              >
                📺 Liste des chaînes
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
  );
}
