"use client";
import { useEffect, useRef, useState } from "react";

const BAD_BROWSER_EXT = ["mkv", "avi", "wmv", "flv", "ts"];

export default function VideoPlayer({ url, poster, hls: isHls = false, ext }: { url: string; poster?: string; hls?: boolean; ext?: string }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    setError(null);

    // Garantir le son actif à 100% et non muet dès le départ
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
          // Fallback anti-blocage autoplay : relance immédiate avec réactivation du son
          video.muted = false;
          video.volume = 1.0;
          video.play().catch(() => {
            // Dernier recours si le navigateur bloque strictement l'audio sans interaction
            video.muted = true;
            video.play().catch(() => {});
            // Réactiver le son dès la première interaction utilisateur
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
      hls = new Hls({
        enableWorker: true,
        lowLatencyMode: true,
        liveSyncDurationCount: 2,
        liveMaxLatencyDurationCount: 6,
        maxBufferLength: 15,
        maxMaxBufferLength: 30,
        maxBufferSize: 25 * 1000 * 1000,
        backBufferLength: 10,
        manifestLoadingTimeOut: 12000,
        manifestLoadingMaxRetry: 4,
        levelLoadingMaxRetry: 4,
        fragLoadingTimeOut: 15000,
        fragLoadingMaxRetry: 5,
        fragLoadingMaxRetryTimeout: 500,
      });

      hls.on(Hls.Events.MANIFEST_PARSED, () => {
        forcePlayWithSound();
      });

      hls.on(Hls.Events.ERROR, (_e: unknown, data: any) => {
        if (!data?.fatal) return;
        if (data.type === Hls.ErrorTypes.NETWORK_ERROR && netRetries < 5) {
          netRetries++;
          setTimeout(() => !cancelled && hls?.startLoad(), 800 * netRetries);
        } else if (data.type === Hls.ErrorTypes.MEDIA_ERROR && mediaRetries < 4) {
          mediaRetries++;
          hls.recoverMediaError();
        } else {
          setError("Cette chaîne est indisponible pour le moment (flux coupé ou refusé par le fournisseur).");
          hls.destroy();
        }
      });

      hls.loadSource(url);
      hls.attachMedia(video);

      // Watchdog anti-freeze
      let lastTime = 0;
      let stuckCount = 0;
      watchdogInterval = setInterval(() => {
        if (!video || video.paused || video.ended) return;
        if (video.currentTime === lastTime) {
          stuckCount++;
          if (stuckCount >= 3) {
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
    <div className="relative">
      <video
        ref={videoRef}
        controls
        autoPlay
        playsInline
        poster={poster}
        preload="auto"
        onError={() =>
          setError(
            unsupported
              ? `Ce fichier est au format .${ext}, que les navigateurs ne lisent pas toujours. Essayez Chrome/Edge ou un autre contenu.`
              : "Impossible de lire cette vidéo (fichier introuvable ou refusé par le fournisseur)."
          )
        }
        className="aspect-video w-full rounded-xl bg-black shadow-2xl"
      />
      {error && <p className="mt-2 text-sm text-red-400">{error}</p>}
    </div>
  );
}
