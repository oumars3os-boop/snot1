"use client";
import { useEffect, useRef, useState } from "react";

const BAD_BROWSER_EXT = ["mkv", "avi", "wmv", "flv", "ts"];

export default function VideoPlayer({ url, poster, hls: isHls = false, ext }: { url: string; poster?: string; hls?: boolean; ext?: string }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [mutedNotice, setMutedNotice] = useState(false);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    setError(null);
    setMutedNotice(false);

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
          video.muted = true;
          setMutedNotice(true);
          video.play().catch(() => {});
        });
      }
    };

    const unlockAudio = () => {
      if (video) {
        video.muted = false;
        video.volume = 1.0;
        setMutedNotice(false);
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
      // Configuration HLS optimisée pour Android TV / box bas-mémoire et anti-freeze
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

      // Watchdog anti-freeze pour box Android TV : détecte les blocages de flux et relance automatiquement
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
      {mutedNotice && (
        <button
          onClick={() => {
            if (videoRef.current) {
              videoRef.current.muted = false;
              videoRef.current.volume = 1.0;
              setMutedNotice(false);
            }
          }}
          className="absolute top-4 right-4 z-30 flex items-center gap-2 rounded-xl bg-brand-600 px-4 py-2 text-xs font-bold text-white shadow-xl animate-pulse hover:bg-brand-500"
        >
          🔊 Cliquer ou appuyer sur OK pour activer le son
        </button>
      )}
      {error && <p className="mt-2 text-sm text-red-400">{error}</p>}
    </div>
  );
}
