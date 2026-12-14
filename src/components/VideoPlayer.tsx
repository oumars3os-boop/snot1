"use client";
import { useEffect, useRef, useState } from "react";

export default function VideoPlayer({ url, poster, hls: isHls = false }: { url: string; poster?: string; hls?: boolean }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    setLoading(true);
    setError(null);

    video.muted = false;
    video.volume = 1.0;

    let hls: any = null;
    let cancelled = false;
    let watchdogInterval: NodeJS.Timeout | null = null;
    let refreshInterval: NodeJS.Timeout | null = null;

    const forcePlay = () => {
      video.muted = false;
      video.volume = 1.0;
      const p = video.play();
      if (p !== undefined) {
        p.catch(() => {
          video.muted = true;
          video.play().catch(() => {});
        });
      }
    };

    const initPlayer = async () => {
      const isM3u8 = url.toLowerCase().includes(".m3u8");
      if (!isHls || !isM3u8) {
        video.src = url;
        forcePlay();
        return;
      }

      const Hls = (await import("hls.js")).default;
      if (cancelled) return;

      if (!Hls.isSupported()) {
        video.src = url;
        forcePlay();
        return;
      }

      // Configuration Avancée : Pré-buffering de 2 minutes (120s) en arrière-plan pour démarrage instantané
      hls = new Hls({
        enableWorker: true,
        lowLatencyMode: false,
        liveSyncDurationCount: 3,
        maxBufferLength: 120,      // 120 secondes (2 minutes) de pré-buffering continu en arrière-plan
        maxMaxBufferLength: 180,   // Mémorisation tampon jusqu'à 3 minutes max
        backBufferLength: 60,      // Conserve 1 minute de retour en arrière en mémoire tampon
        fragLoadingTimeOut: 20000,
        manifestLoadingTimeOut: 15000,
        xhrSetup: function (xhr) {
          xhr.setRequestHeader("X-Requested-With", "com.canalplus.androidtv");
        },
      });

      hls.on(Hls.Events.MANIFEST_PARSED, () => {
        setLoading(false);
        forcePlay();
      });

      hls.on(Hls.Events.FRAG_LOADED, () => {
        setLoading(false);
      });

      hls.on(Hls.Events.ERROR, (_e: unknown, data: any) => {
        if (!data?.fatal) return;
        try {
          hls.recoverMediaError();
          hls.startLoad();
        } catch {
          setError("Erreur de décodage vidéo.");
        }
      });

      hls.loadSource(url);
      hls.attachMedia(video);

      refreshInterval = setInterval(() => {
        if (hls && !cancelled) {
          try { hls.startLoad(); } catch {}
        }
      }, 5000);

      // Watchdog anti-freeze
      let lastTime = 0;
      let stuckCount = 0;
      watchdogInterval = setInterval(() => {
        if (!video || video.paused || video.ended) return;
        if (video.currentTime === lastTime) {
          stuckCount++;
          if (stuckCount >= 4) {
            stuckCount = 0;
            if (hls) {
              hls.recoverMediaError();
              hls.startLoad();
            } else {
              video.load();
              forcePlay();
            }
          }
        } else {
          stuckCount = 0;
          lastTime = video.currentTime;
        }
      }, 1000);
    };

    initPlayer();

    const handlePlaying = () => setLoading(false);
    video.addEventListener("playing", handlePlaying);

    return () => {
      cancelled = true;
      if (watchdogInterval) clearInterval(watchdogInterval);
      if (refreshInterval) clearInterval(refreshInterval);
      video.removeEventListener("playing", handlePlaying);
      hls?.destroy();
      video.pause();
      video.removeAttribute("src");
      video.load();
    };
  }, [url, isHls]);

  return (
    <div className="fixed inset-0 z-50 bg-black flex items-center justify-center overflow-hidden w-screen h-screen select-none">
      <video
        ref={videoRef}
        controls
        autoPlay
        playsInline
        // @ts-ignore
        webkit-playsinline="true"
        poster={poster}
        preload="auto"
        className="w-full h-full object-contain bg-black"
      />

      {loading && !error && (
        <div className="absolute inset-0 z-20 flex flex-col items-center justify-center bg-black/80 gap-3">
          <div className="h-10 w-10 animate-spin rounded-full border-4 border-brand-500 border-t-transparent"></div>
          <p className="text-sm font-semibold text-zinc-300 animate-pulse">Pré-buffering et chargement du flux (2 min)…</p>
        </div>
      )}
      {error && (
        <div className="absolute inset-0 z-30 flex flex-col items-center justify-center bg-black/95 p-6 text-center gap-2">
          <p className="text-base font-bold text-red-400">⚠️ {error}</p>
        </div>
      )}
    </div>
  );
}
