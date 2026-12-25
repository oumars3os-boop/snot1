"use client";

import { useEffect, useRef, useState, useCallback } from "react";
import { isYouTubeUrl, getYouTubeEmbedUrl } from "@/lib/systemYouTube";

// Réserve de vidéo à accumuler avant d'afficher l'image (secondes). Plus grand = moins de coupures, démarrage plus long.
const START_RESERVE = 10;
const RESUME_RESERVE = 8; // après une coupure
const MAX_WAIT_MS = 15000; // au-delà, on lance avec ce qui est disponible

export default function VideoPlayer({ url, poster, hls: isHls = false, onStalled }: { url: string; poster?: string; hls?: boolean; onStalled?: () => void }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  // Dans une référence : la fonction change à chaque rendu et ne doit pas relancer la vidéo.
  const onStalledRef = useRef(onStalled);
  onStalledRef.current = onStalled;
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

  // Initialisation ultra-rapide avec Hls.js pur (sans Video.js)
  useEffect(() => {
    if (isYouTube) {
      setLoading(false);
      setError(null);
      return;
    }

    const video = videoRef.current;
    if (!video || !url) return;

    setLoading(true);
    setError(null);

    video.muted = false;
    video.volume = 1.0;

    let hlsInstance: any = null;
    let tsPlayer: any = null;
    let cancelled = false;
    let networkRetries = 0;
    let mediaRetries = 0;

    const fail = (message: string) => {
      setError(message);
      setLoading(false);
    };

    // Réserve : la vidéo reste en pause pendant que le lecteur télécharge en avance.
    let gate: ReturnType<typeof setInterval> | null = null;
    const stopGate = () => {
      if (gate) clearInterval(gate);
      gate = null;
    };
    const ahead = () => {
      const b = video.buffered;
      for (let i = 0; i < b.length; i++) {
        if (b.start(i) <= video.currentTime + 0.5 && b.end(i) > video.currentTime) return b.end(i) - video.currentTime;
      }
      return 0;
    };
    const start = () => {
      video.play().catch(() => {
        video.muted = true;
        video.play().catch(() => setLoading(false));
      });
    };
    const playWithReserve = (reserve: number) => {
      stopGate();
      video.pause();
      setLoading(true);
      const since = Date.now();
      gate = setInterval(() => {
        const stock = ahead();
        const rest = Number.isFinite(video.duration) ? video.duration - video.currentTime : Infinity;
        const full = stock >= Math.min(reserve, rest - 0.5);
        const late = Date.now() - since >= MAX_WAIT_MS && video.readyState >= 3;
        if (full || late) {
          stopGate();
          start();
        }
      }, 500);
    };

    // Blocage = 10 s sans image (une simple mise en mémoire tampon ne compte pas).
    let stallTimer: ReturnType<typeof setTimeout> | null = null;
    const clearStall = () => {
      if (stallTimer) clearTimeout(stallTimer);
      stallTimer = null;
    };
    const watchStall = () => {
      if (stallTimer) return;
      stallTimer = setTimeout(() => {
        stallTimer = null;
        // Pendant la mise en réserve, des données qui arrivent ne sont pas un blocage.
        if (gate ? ahead() === 0 : !video.paused || video.currentTime === 0) onStalledRef.current?.();
      }, 10000);
    };
    // Rien n'a démarré après 40 s : on l'annonce au lieu de charger sans fin.
    const startTimer = setTimeout(() => {
      if (video.readyState < 2) fail("La vidéo ne démarre pas. Réessayez plus tard.");
    }, 40000);

    // Direct qui n'est pas en HLS (flux .ts continu) : lecture avec mpegts.js.
    const playTs = async () => {
      const { default: mpegts } = await import("mpegts.js");
      if (cancelled) return;
      if (!mpegts.isSupported()) return fail("Format de chaîne non pris en charge par cet appareil.");
      tsPlayer = mpegts.createPlayer({ type: "mpegts", isLive: true, url: new URL(url, window.location.origin).toString() });
      tsPlayer.on(mpegts.Events.ERROR, () => fail("Chaîne hors service ou lien IPTV expiré."));
      tsPlayer.attachMediaElement(video);
      tsPlayer.load();
      playWithReserve(START_RESERVE);
    };

    const initPlayer = async () => {
      const lowerUrl = url.toLowerCase();
      const isM3u8Stream = isHls || lowerUrl.includes(".m3u8");

      try {
        if (isM3u8Stream) {
          const { default: Hls } = await import("hls.js");
          if (cancelled) return;

          if (Hls.isSupported()) {
            const hls = new Hls({
              enableWorker: true,
              lowLatencyMode: false,
              maxBufferLength: 60,
              maxMaxBufferLength: 120,
              backBufferLength: 30,
              maxBufferSize: 64 * 1000 * 1000,
              liveSyncDurationCount: 4,
              fragLoadingTimeOut: 10000,
              manifestLoadingTimeOut: 10000,
            });
            hlsInstance = hls;

            hls.loadSource(url);
            hls.attachMedia(video);

            hls.on(Hls.Events.MANIFEST_PARSED, () => {
              if (cancelled) return;
              playWithReserve(START_RESERVE);
            });

            hls.on(Hls.Events.FRAG_LOADED, () => {
              if (cancelled) return;
              if (!gate) setLoading(false);
              setError(null);
            });

            hls.on(Hls.Events.ERROR, (_event: unknown, data: any) => {
              if (cancelled || !data?.fatal) return;
              if (data.details === "manifestParsingError") {
                hls.destroy();
                hlsInstance = null;
                void playTs().catch(() => fail("Impossible de décoder ce flux."));
                return;
              }
              if (data.type === Hls.ErrorTypes.NETWORK_ERROR && networkRetries++ < 3) {
                console.warn("[SnotNetwork] Erreur réseau HLS, reconnexion...");
                // Si la liste elle-même a échoué, startLoad() ne suffit pas.
                if (String(data.details).startsWith("manifest")) hls.loadSource(url);
                else hls.startLoad();
                watchStall();
                return;
              }
              if (data.type === Hls.ErrorTypes.MEDIA_ERROR && mediaRetries++ < 3) {
                hls.recoverMediaError();
                return;
              }
              fail("Chaîne hors service ou lien IPTV expiré.");
              onStalledRef.current?.();
            });
            return;
          }
        }

        // Lecture HTML5 native (MP4 ou Safari natif)
        video.src = url;
        video.load();
        playWithReserve(START_RESERVE);

      } catch (err: any) {
        console.error("[SnotVideo] Erreur d'initialisation du lecteur :", err);
        setError("Impossible de décoder ce flux. Chaîne potentiellement hors service.");
        setLoading(false);
      }
    };

    void initPlayer();

    const onPlaying = () => {
      clearStall();
      clearTimeout(startTimer);
      networkRetries = 0;
      mediaRetries = 0;
      setLoading(false);
      setError(null);
    };
    const onWaiting = () => {
      setLoading(true);
      watchStall();
      // Coupure en cours de lecture : on reconstitue la réserve avant de repartir.
      if (!gate && !video.paused && video.currentTime > 0) playWithReserve(RESUME_RESERVE);
    };
    // Après une avance rapide en pause, « playing » n'arrive pas : on retire quand même le voile.
    const onReady = () => {
      clearStall();
      if (!gate) setLoading(false);
    };
    // Lecture directe (films) : format refusé ou lien en erreur.
    const onVideoError = () => {
      if (!hlsInstance && !tsPlayer && video.getAttribute("src")) {
        fail("Cette vidéo ne peut pas être lue (lien en erreur ou format non pris en charge par le navigateur).");
      }
    };
    const onTimeUpdate = () => {
      try {
        const cur = Number(video.currentTime) || 0;
        const mins = Math.floor(cur / 60);
        const secs = Math.floor(cur % 60);
        setTimeText(`${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")} · Direct Temps Réel`);
      } catch {}
    };

    // Lecture lancée (par nous ou par l'utilisateur) : la mise en réserve est terminée.
    video.addEventListener("play", stopGate);
    video.addEventListener("playing", onPlaying);
    video.addEventListener("waiting", onWaiting);
    video.addEventListener("canplay", onReady);
    video.addEventListener("seeked", onReady);
    video.addEventListener("error", onVideoError);
    watchStall();
    video.addEventListener("timeupdate", onTimeUpdate);

    return () => {
      cancelled = true;
      stopGate();
      video.removeEventListener("play", stopGate);
      video.removeEventListener("playing", onPlaying);
      video.removeEventListener("waiting", onWaiting);
      video.removeEventListener("canplay", onReady);
      video.removeEventListener("seeked", onReady);
      video.removeEventListener("error", onVideoError);
      clearStall();
      clearTimeout(startTimer);
      tsPlayer?.destroy();
      video.removeEventListener("timeupdate", onTimeUpdate);
      hlsInstance?.destroy();
      video.pause();
      video.removeAttribute("src");
      video.load();
    };
  }, [url, isHls, isYouTube]);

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

      <video
        ref={videoRef}
        controls
        playsInline
        // @ts-ignore
        webkit-playsinline="true"
        poster={poster}
        preload="auto"
        className="w-full h-full object-contain bg-black"
      />

      {loading && !error && (
        <div className="absolute inset-0 z-20 flex flex-col items-center justify-center bg-black/85 gap-3 pointer-events-none">
          <div className="h-10 w-10 animate-spin rounded-full border-4 border-brand-500 border-t-transparent"></div>
          <p className="text-sm font-semibold text-zinc-200 animate-pulse">Mise en réserve de la vidéo…</p>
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
