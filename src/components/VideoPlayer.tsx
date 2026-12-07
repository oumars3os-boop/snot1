"use client";
import { useEffect, useRef, useState } from "react";

const BAD_BROWSER_EXT = ["mkv", "avi", "wmv", "flv", "ts"];

export default function VideoPlayer({ url, poster, hls: isHls = false, ext }: { url: string; poster?: string; hls?: boolean; ext?: string }) {
  const videoRef = useRef<HTMLVideoElement>(null);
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
    setError(null);

    // Son actif automatiquement à 100% sans aucun bouton ni interface de volume
    video.muted = false;
    video.volume = 1.0;

    let hls: any = null;
    let cancelled = false;
    let netRetries = 0;
    let mediaRetries = 0;
    let watchdogInterval: NodeJS.Timeout | null = null;

    const forcePlayWithSound = () => {
      video.muted = false;
      video.volume = 1.0;
      const p = video.play();
      if (p !== undefined) {
        p.catch(() => {
          video.muted = false;
          video.volume = 1.0;
          video.play().catch(() => {});
        });
      }
    };

    (async () => {
      if (!isHls || video.canPlayType("application/vnd.apple.mpegurl")) {
        video.src = url;
        forcePlayWithSound();
        return;
      }
      const Hls = (await import("hls.js")).default;
      if (cancelled) return;
      if (!Hls.isSupported()) {
        setError("Ce navigateur ne sait pas lire les flux en direct.");
        return;
      }
      // Configuration Double Buffer (Tampon de 5 secondes d'avance en arrière-plan) et Auto-Réparation
      hls = new Hls({
        enableWorker: true, // Téléchargement et parsing des segments hors du thread principal
        lowLatencyMode: false,
        liveSyncDurationCount: 5, // Double Buffer : 5 secondes d'avance en arrière-plan (Time-shift de sécurité)
        liveMaxLatencyDurationCount: 12,
        maxBufferLength: 30, // Tampon mémoire jusqu'à 30 secondes en arrière-plan
        maxMaxBufferLength: 60,
        maxBufferSize: 35 * 1000 * 1000,
        backBufferLength: 10,
        highBufferWatchdogPeriod: 1, // Surveillance continue de l'état du buffer chaque seconde
        manifestLoadingTimeOut: 12000,
        manifestLoadingMaxRetry: 5,
        levelLoadingMaxRetry: 5,
        fragLoadingTimeOut: 15000,
        fragLoadingMaxRetry: 6,
        fragLoadingMaxRetryTimeout: 400,
      });

      hls.on(Hls.Events.MANIFEST_PARSED, () => {
        forcePlayWithSound();
      });

      hls.on(Hls.Events.ERROR, (_e: unknown, data: any) => {
        if (!data?.fatal) return;
        if (data.type === Hls.ErrorTypes.NETWORK_ERROR && netRetries < 6) {
          netRetries++;
          setTimeout(() => !cancelled && hls?.startLoad(), 500 * netRetries);
        } else if (data.type === Hls.ErrorTypes.MEDIA_ERROR && mediaRetries < 5) {
          mediaRetries++;
          hls.recoverMediaError();
        } else {
          // Auto-réparation silencieuse sans interrompre l'affichage
          hls.recoverMediaError();
          hls.startLoad();
        }
      });

      hls.loadSource(url);
      hls.attachMedia(video);

      // Watchdog d'auto-réparation en arrière-plan : détecte les blocages et répare en silence
      let lastTime = 0;
      let stuckCount = 0;
      watchdogInterval = setInterval(() => {
        if (!video || video.paused || video.ended) {
          if (isHls && video && video.paused && !cancelled) {
            video.play().catch(() => {});
          }
          return;
        }
        if (video.currentTime === lastTime) {
          stuckCount++;
          if (stuckCount >= 2) {
            stuckCount = 0;
            if (hls) {
              hls.recoverMediaError();
              hls.startLoad();
            } else {
              video.load();
              video.play().catch(() => {});
            }
          }
        } else {
          stuckCount = 0;
          lastTime = video.currentTime;
        }
      }, 1000);
    })();

    return () => {
      cancelled = true;
      if (watchdogInterval) clearInterval(watchdogInterval);
      hls?.destroy();
      video.pause();
      video.removeAttribute("src");
      video.load();
    };
  }, [url, isHls]);

  const unsupported = !isHls && ext && BAD_BROWSER_EXT.includes(ext.toLowerCase());
  return (
    <div className="relative h-full w-full bg-black flex items-center justify-center">
      <video
        ref={videoRef}
        controls={false} // Aucune interface de volume, ni barre de contrôle à l'écran
        autoPlay
        playsInline
        poster={poster}
        preload="auto"
        onPlay={(e) => {
          if (isHls && e.currentTarget.paused) {
            e.currentTarget.play().catch(() => {});
          }
        }}
        onError={() =>
          setError(
            unsupported
              ? `Ce fichier est au format .${ext}, que les navigateurs ne lisent pas toujours.`
              : "Impossible de lire ce flux."
          )
        }
        className="h-full w-full object-contain bg-black"
      />
      {error && <p className="absolute bottom-4 left-4 z-30 text-sm text-red-400 bg-black/80 px-3 py-1 rounded">{error}</p>}
    </div>
  );
}
