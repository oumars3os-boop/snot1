"use client";

import { useEffect, useRef, useState, useCallback } from "react";
import videojs from "video.js";
import "video.js/dist/video-js.css";
import { isYouTubeUrl, getYouTubeEmbedUrl } from "@/lib/systemYouTube";

export default function VideoPlayer({ url, poster, hls: isHls = false, onStalled }: { url: string; poster?: string; hls?: boolean; onStalled?: () => void }) {
  const stalledRef = useRef(onStalled);
  stalledRef.current = onStalled;
  const stallTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const clearStall = useCallback(() => {
    if (stallTimer.current) clearTimeout(stallTimer.current);
    stallTimer.current = null;
  }, []);

  const armStall = useCallback(() => {
    if (stallTimer.current) return;
    stallTimer.current = setTimeout(() => {
      stallTimer.current = null;
      stalledRef.current?.();
    }, 10000);
  }, []);

  useEffect(() => {
    clearStall();
    armStall();
    return clearStall;
  }, [url, armStall, clearStall]);

  const containerRef = useRef<HTMLDivElement | null>(null);
  const playerRef = useRef<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [timeText, setTimeText] = useState<string>("00:00 / Direct Temps Réel");

  const isYouTube = isYouTubeUrl(url);
  const embedUrl = isYouTube ? getYouTubeEmbedUrl(url) : null;

  const handleBack = useCallback(() => {
    if (window.history.length > 1) {
      window.history.back();
    } else {
      window.location.href = "/live";
    }
  }, []);

  // Gestion de la télécommande TV (D-Pad : Retour pour quitter)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" || e.key === "Backspace" || e.keyCode === 8 || e.keyCode === 27) {
        e.preventDefault();
        handleBack();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [handleBack]);

  // Initialisation unique de Video.js
  useEffect(() => {
    if (isYouTube || !containerRef.current) return;

    let videoElement = containerRef.current.querySelector("video");
    if (!videoElement) {
      videoElement = document.createElement("video");
      videoElement.className = "video-js vjs-big-play-centered w-full h-full object-contain";
      videoElement.setAttribute("playsinline", "true");
      videoElement.setAttribute("webkit-playsinline", "true");
      containerRef.current.appendChild(videoElement);
    }

    const lowerUrl = url ? url.toLowerCase() : "";
    const isM3u8 = isHls || lowerUrl.includes(".m3u8");
    const isMp4 = lowerUrl.includes(".mp4");
    const mimeType = isM3u8
      ? "application/x-mpegURL"
      : isMp4
      ? "video/mp4"
      : "application/x-mpegURL";

    if (!playerRef.current) {
      const playerOptions: any = {
        autoplay: true,
        controls: true,
        responsive: true,
        fluid: false,
        preload: "auto",
        liveui: true,
        liveTracker: {
          trackingThreshold: 0,
          liveTolerance: 15,
        },
        poster: poster,
        sources: [
          {
            src: url,
            type: mimeType,
          },
        ],
        html5: {
          vhs: {
            overrideNative: true,
            enableLowInitialPlaylist: true,
            smoothQualityChange: true,
            maxBufferLength: 60,
            maxMaxBufferLength: 120,
            bandwidth: 5000000,
          },
          nativeAudioTracks: false,
          nativeVideoTracks: false,
        },
      };

      const player = videojs(videoElement, playerOptions, function (this: any) {
        const p = this;
        if (!p) return;
        try {
          p.volume(1.0);
          p.muted(false);
          const playPromise = p.play();
          if (playPromise !== undefined && typeof playPromise.then === "function") {
            playPromise.catch(() => {
              try {
                p.muted(true);
                p.play().catch(() => {});
              } catch {}
            });
          }
        } catch {}
      });

      player.on("playing", () => {
        clearStall();
        setLoading(false);
        setError(null);
      });

      player.on("timeupdate", () => {
        clearStall();
        try {
          const cur = Number(player.currentTime()) || 0;
          const mins = Math.floor(cur / 60);
          const secs = Math.floor(cur % 60);
          const formatted = `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
          setTimeText(`${formatted} · Direct Temps Réel Continu`);
        } catch {}
      });

      player.on("waiting", () => {
        armStall();
        setLoading(true);
      });

      player.on("error", () => {
        let msg = "Erreur de lecture du flux.";
        try {
          const errObj = player.error();
          if (errObj && errObj.message) msg = errObj.message;
        } catch {}
        console.warn("[VideoJS] Erreur de lecture du flux:", msg);
        setError("Chaîne hors service ou flux inaccessible.");
        setLoading(false);
      });

      playerRef.current = player;
    } else {
      const player = playerRef.current;
      setLoading(true);
      setError(null);
      try {
        player.src({ src: url, type: mimeType });
        player.load();
        const playPromise = player.play();
        if (playPromise !== undefined && typeof playPromise.then === "function") {
          playPromise.catch(() => {
            try {
              player.muted(true);
              player.play().catch(() => {});
            } catch {}
          });
        }
      } catch (e) {
        console.error("[VideoJS] Erreur lors du changement de source:", e);
      }
    }
  }, [url, isHls, isYouTube, poster]);

  // Nettoyage lors du démontage du composant
  useEffect(() => {
    return () => {
      if (playerRef.current) {
        try {
          playerRef.current.dispose();
        } catch {}
        playerRef.current = null;
      }
    };
  }, []);

  if (isYouTube && embedUrl) {
    return (
      <div className="fixed inset-0 z-50 bg-black flex flex-col items-center justify-center overflow-hidden w-screen h-screen select-none">
        <iframe
          src={embedUrl}
          className="w-full h-full border-0 bg-black"
          allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
          allowFullScreen
          title="Lecteur Vidéo YouTube"
        />
        <button
          onClick={handleBack}
          className="absolute top-4 left-4 z-50 rounded-xl bg-zinc-800/80 px-4 py-2 text-sm font-bold text-white backdrop-blur hover:bg-zinc-700"
        >
          ← Retour
        </button>
      </div>
    );
  }

  return (
    <div className="fixed inset-0 z-50 bg-black flex items-center justify-center overflow-hidden w-screen h-screen select-none">
      {/* Barre supérieure d'information et temps réel continu */}
      <div className="absolute top-4 left-4 right-4 z-40 flex items-center justify-between pointer-events-none">
        <button
          onClick={handleBack}
          className="pointer-events-auto rounded-xl bg-zinc-900/90 border border-zinc-700 px-5 py-2.5 text-sm font-bold text-white shadow-lg backdrop-blur hover:bg-zinc-800 transition focus:ring-2 focus:ring-brand-500"
        >
          ← Retour (Télécommande)
        </button>
        <div className="pointer-events-auto rounded-xl bg-zinc-900/95 border border-zinc-700 px-4 py-2 text-xs font-semibold text-zinc-300 shadow-lg backdrop-blur flex items-center gap-2">
          <span className="h-2.5 w-2.5 rounded-full bg-emerald-500 animate-ping"></span>
          <span>🔴 EN DIRECT TEMPS RÉEL ({timeText})</span>
        </div>
      </div>

      <div ref={containerRef} className="w-full h-full flex items-center justify-center bg-black" />

      {loading && !error && (
        <div className="absolute inset-0 z-20 flex flex-col items-center justify-center bg-black/85 gap-3 pointer-events-none">
          <div className="h-10 w-10 animate-spin rounded-full border-4 border-brand-500 border-t-transparent"></div>
          <p className="text-sm font-semibold text-zinc-200 animate-pulse">Chargement en direct temps réel continu…</p>
        </div>
      )}

      {error && (
        <div className="absolute inset-0 z-30 flex flex-col items-center justify-center bg-black/95 p-6 text-center gap-4">
          <div className="rounded-2xl border border-red-500/35 bg-red-950/30 p-6 max-w-md w-full space-y-3">
            <p className="text-lg font-bold text-red-400">⚠️ Chaîne hors service</p>
            <p className="text-sm text-zinc-300">{error}</p>
            <div className="flex gap-3 justify-center pt-2">
              <button
                onClick={() => window.location.reload()}
                className="rounded-xl bg-brand-600 px-5 py-2.5 text-sm font-bold text-white shadow-lg hover:bg-brand-500 transition"
              >
                🔄 Réessayer
              </button>
              <button
                onClick={handleBack}
                className="rounded-xl bg-zinc-800 px-5 py-2.5 text-sm font-bold text-white shadow-lg hover:bg-zinc-700 transition"
              >
                ← Quitter
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
