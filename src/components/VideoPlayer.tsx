"use client";
import { useEffect, useRef, useState } from "react";

const BAD_BROWSER_EXT = ["mkv", "avi", "wmv", "flv", "ts"];

export default function VideoPlayer({ url, poster, hls: isHls = false, ext }: { url: string; poster?: string; hls?: boolean; ext?: string }) {
  const videoRef = useRef<HTMLVideoElement>(null);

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

    // Son actif automatiquement à 100% sans aucun bouton ni interface de volume
    video.muted = false;
    video.volume = 1.0;

    let hls: any = null;
    let cancelled = false;
    let netRetries = 0;
    let mediaRetries = 0;
    let watchdogInterval: NodeJS.Timeout | null = null;
    let blackScreenInterval: NodeJS.Timeout | null = null;
    let refreshInterval: NodeJS.Timeout | null = null;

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
      if (!Hls.isSupported()) return;

      // Configuration Double Buffer et adaptation HLS anti-écran noir pour box Android
      hls = new Hls({
        enableWorker: true,
        lowLatencyMode: false,
        liveSyncDurationCount: 10, // Double Buffer : 10 secondes de décalage de sécurité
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
        fragLoadingMaxRetryTimeout: 400,
      });

      hls.on(Hls.Events.MANIFEST_PARSED, () => {
        forcePlayWithSound();
      });

      hls.on(Hls.Events.ERROR, (_e: unknown, data: any) => {
        if (!data?.fatal) return;
        if (data.type === Hls.ErrorTypes.NETWORK_ERROR && netRetries < 10) {
          netRetries++;
          setTimeout(() => !cancelled && hls?.startLoad(), 500 * netRetries);
        } else if (data.type === Hls.ErrorTypes.MEDIA_ERROR && mediaRetries < 8) {
          mediaRetries++;
          hls.recoverMediaError();
        } else {
          try {
            hls.recoverMediaError();
            hls.startLoad();
          } catch {}
        }
      });

      hls.loadSource(url);
      hls.attachMedia(video);

      // Actualisation forcée en arrière-plan toutes les 5 secondes (Anti-blocage transparent)
      refreshInterval = setInterval(() => {
        if (hls && !cancelled) {
          try {
            hls.startLoad();
          } catch {}
        }
      }, 5000);

      // Watchdog anti-freeze invisible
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

      // Détecteur et correcteur d'écran noir (Son OK mais image absente / non décodée en 4K/8K)
      let blackCheckCount = 0;
      blackScreenInterval = setInterval(() => {
        if (!video || video.paused || video.ended) return;
        // Si le son joue (currentTime > 1) mais que videoWidth est 0 (décodage matériel 4K/8K en échec / écran noir)
        if (video.currentTime > 1 && video.videoWidth === 0) {
          blackCheckCount++;
          if (blackCheckCount >= 2) {
            blackCheckCount = 0;
            if (hls) {
              if (hls.levels && hls.levels.length > 1) {
                // Fallback automatique vers une résolution inférieure (HD/SD) pour débloquer le décodeur de la box
                hls.currentLevel = Math.max(0, hls.currentLevel - 1);
              } else {
                hls.recoverMediaError();
              }
            }
          }
        } else {
          blackCheckCount = 0;
        }
      }, 1500);
    })();

    return () => {
      cancelled = true;
      if (watchdogInterval) clearInterval(watchdogInterval);
      if (refreshInterval) clearInterval(refreshInterval);
      if (blackScreenInterval) clearInterval(blackScreenInterval);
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
        controls={false} // Zéro écriture, zéro barre de volume, zéro overlay (style 100% TV réelle)
        autoPlay
        playsInline
        poster={poster}
        preload="auto"
        onPlay={(e) => {
          if (isHls && e.currentTarget.paused) {
            e.currentTarget.play().catch(() => {});
          }
        }}
        className="h-full w-full object-contain bg-black"
      />
    </div>
  );
}
