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
        e.preventDefault(); // Interdit la pause sur le direct
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isHls]);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    setError(null);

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
          video.play().catch(() => {
            video.muted = true;
            video.play().catch(() => {});
            const enableAudio = () => {
              if (video) {
                video.muted = false;
                video.volume = 1.0;
                video.play().catch(() => {});
              }
              window.removeEventListener("click", enableAudio);
              window.removeEventListener("keydown", enableAudio);
              window.removeEventListener("touchstart", enableAudio);
            };
            window.addEventListener("click", enableAudio);
            window.addEventListener("keydown", enableAudio);
            window.addEventListener("touchstart", enableAudio);
          });
        });
      }
    };

    const unlockAudio = () => {
      if (video) {
        video.muted = false;
        video.volume = 1.0;
      }
    };

    window.addEventListener("click", unlockAudio, { once: true });
    window.addEventListener("keydown", unlockAudio, { once: true });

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
      // Configuration ultra-rapide pour zapping instantané et zéro écran noir
      hls = new Hls({
        enableWorker: true,
        lowLatencyMode: true,
        liveSyncDurationCount: 1,
        liveMaxLatencyDurationCount: 4,
        maxBufferLength: 10,
        maxMaxBufferLength: 20,
        maxBufferSize: 20 * 1000 * 1000,
        backBufferLength: 5,
        manifestLoadingTimeOut: 8000,
        manifestLoadingMaxRetry: 5,
        levelLoadingMaxRetry: 5,
        fragLoadingTimeOut: 10000,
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
          setError("Cette chaîne est indisponible pour le moment (flux coupé ou refusé par le fournisseur).");
          hls.destroy();
        }
      });

      hls.loadSource(url);
      hls.attachMedia(video);

      // Watchdog anti-freeze ultra-réactif
      let lastTime = 0;
      let stuckCount = 0;
      watchdogInterval = setInterval(() => {
        if (!video || video.paused || video.ended) {
          if (isHls && video && video.paused && !cancelled) {
            // Empêcher toute pause sur le direct : relancer immédiatement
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
            } else {
              video.load();
              video.play().catch(() => {});
            }
          }
        } else {
          stuckCount = 0;
          lastTime = video.currentTime;
        }
      }, 800);
    })();

    return () => {
      cancelled = true;
      if (watchdogInterval) clearInterval(watchdogInterval);
      window.removeEventListener("click", unlockAudio);
      window.removeEventListener("keydown", unlockAudio);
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
        controls={!isHls} // Pas de contrôles (pas de barre de pause/seek) sur les chaînes en direct
        autoPlay
        playsInline
        poster={poster}
        preload="auto"
        onPlay={(e) => {
          // Forcer la lecture en cas de tentative de pause sur le direct
          if (isHls && e.currentTarget.paused) {
            e.currentTarget.play().catch(() => {});
          }
        }}
        onError={() =>
          setError(
            unsupported
              ? `Ce fichier est au format .${ext}, que les navigateurs ne lisent pas toujours. Essayez Chrome/Edge ou un autre contenu.`
              : "Impossible de lire cette vidéo (fichier introuvable ou refusé par le fournisseur)."
          )
        }
        className="h-full w-full object-contain bg-black"
      />
      {error && <p className="absolute bottom-4 left-4 z-30 text-sm text-red-400 bg-black/80 px-3 py-1 rounded">{error}</p>}
    </div>
  );
}
