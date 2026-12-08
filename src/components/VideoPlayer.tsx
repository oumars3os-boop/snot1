"use client";
import { useEffect, useRef, useState } from "react";

const BAD_BROWSER_EXT = ["mkv", "avi", "wmv", "flv", "ts"];

export default function VideoPlayer({ url, poster, hls: isHls = false, ext }: { url: string; poster?: string; hls?: boolean; ext?: string }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Empêcher la pause sur les chaînes en direct (comportement de vraie TV)
  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (isHls && (e.code === "Space" || e.key === " " || e.key === "MediaPlayPause" || e.key === "MediaPause")) {
        e.preventDefault();
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isHls]);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;

    // Réinitialisation propre de l'état d'erreur et de chargement à chaque changement d'URL
    setLoading(true);
    setError(null);

    video.muted = false;
    video.volume = 1.0;

    let hls: any = null;
    let cancelled = false;
    let watchdogInterval: NodeJS.Timeout | null = null;
    let reloadTimeout: NodeJS.Timeout | null = null;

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

    // Détection de flux protégé par DRM (chiffrement)
    const handleEncrypted = () => {
      setError("Cette chaîne est protégée par un DRM et ne peut pas être lue.");
      setLoading(false);
    };
    video.addEventListener("encrypted", handleEncrypted);

    // Rechargement de secours sans modifier l'URL signée (ne modifie pas l'URL pour ne pas casser HMAC/403)
    reloadTimeout = setTimeout(() => {
      if (video && video.readyState < 2 && !cancelled && !error) {
        if (hls) {
          try {
            hls.stopLoad();
            hls.startLoad();
          } catch {}
        } else {
          video.load();
          forcePlay();
        }
      }
    }, 6000);

    const initPlayer = async () => {
      const isMaintenance = /maintenance/i.test(url) || (/\.mp4(\?|$)/i.test(url) && !url.startsWith("/api/stream") && isHls);
      if (isMaintenance) {
        setError("Cette chaîne est indisponible pour le moment.");
        setLoading(false);
        return;
      }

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

      hls = new Hls({
        enableWorker: true,
        lowLatencyMode: false,
        liveSyncDurationCount: 10,
        liveMaxLatencyDurationCount: 20,
        maxBufferLength: 30,
        maxMaxBufferLength: 60,
        maxBufferSize: 35 * 1000 * 1000,
        backBufferLength: 10,
        highBufferWatchdogPeriod: 1,
        manifestLoadingTimeOut: 10000,
        manifestLoadingMaxRetry: 10,
        levelLoadingMaxRetry: 10,
        fragLoadingTimeOut: 12000,
        fragLoadingMaxRetry: 10,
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

      // Gestion spécifique des types d'erreurs HLS
      hls.on(Hls.Events.ERROR, (_e: unknown, data: any) => {
        if (!data?.fatal) return;

        if (data.type === Hls.ErrorTypes.NETWORK_ERROR) {
          try { hls.startLoad(); } catch {}
        } else if (data.type === Hls.ErrorTypes.MEDIA_ERROR) {
          try { hls.recoverMediaError(); } catch {}
        } else {
          setError("Cette chaîne est indisponible pour le moment.");
          setLoading(false);
          try { hls.destroy(); } catch {}
        }
      });

      hls.loadSource(url);
      hls.attachMedia(video);

      // Watchdog anti-freeze (relance silencieuse si la vidéo est bloquée)
      let lastTime = 0;
      let stuckCount = 0;
      watchdogInterval = setInterval(() => {
        if (!video || video.paused || video.ended) {
          if (isHls && video && video.paused && !cancelled && !error) {
            video.play().catch(() => {});
          }
          return;
        }
        if (video.currentTime === lastTime) {
          stuckCount++;
          if (stuckCount >= 3) {
            stuckCount = 0;
            if (hls) {
              try {
                hls.recoverMediaError();
                hls.startLoad();
              } catch {}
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
      if (reloadTimeout) clearTimeout(reloadTimeout);
      video.removeEventListener("playing", handlePlaying);
      video.removeEventListener("encrypted", handleEncrypted);
      hls?.destroy();
      video.pause();
      video.removeAttribute("src");
      video.load();
    };
  }, [url, isHls]);

  const unsupported = !isHls && ext && BAD_BROWSER_EXT.includes(ext.toLowerCase());
  return (
    <div className="relative h-full w-full bg-black flex items-center justify-center overflow-hidden select-none">
      <video
        ref={videoRef}
        controls={false}
        autoPlay
        playsInline
        // @ts-ignore
        webkit-playsinline="true"
        poster={poster}
        preload="auto"
        className="h-full w-full object-contain bg-black"
      />
      {loading && !error && (
        <div className="absolute inset-0 z-20 flex flex-col items-center justify-center bg-black/90 gap-3">
          <div className="h-10 w-10 animate-spin rounded-full border-4 border-brand-500 border-t-transparent"></div>
          <p className="text-sm font-semibold text-zinc-300 animate-pulse">Connexion à la chaîne en cours…</p>
        </div>
      )}
      {error && (
        <div className="absolute inset-0 z-30 flex flex-col items-center justify-center bg-black/95 p-6 text-center gap-2">
          <p className="text-base font-bold text-red-400">⚠️ {error}</p>
          <p className="text-xs text-zinc-400">Flux protégé ou indisponible pour le moment.</p>
        </div>
      )}
    </div>
  );
}
