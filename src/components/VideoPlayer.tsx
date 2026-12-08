"use client";
import { useEffect, useRef, useState } from "react";

const BAD_BROWSER_EXT = ["mkv", "avi", "wmv", "flv", "ts"];

// 1. Détection automatique des fonctionnalités du navigateur (Feature Detection)
function detectCapabilities(video: HTMLVideoElement) {
  const nativeHls = video.canPlayType("application/vnd.apple.mpegurl") !== "";
  const mediaSource = typeof window !== "undefined" && "MediaSource" in window;
  const mseHls = mediaSource && (window.MediaSource as any).isTypeSupported("video/mp4; codecs=\"avc1.42E01E, mp4a.40.2\"");
  return { nativeHls, mediaSource, mseHls };
}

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

    video.muted = false;
    video.volume = 1.0;

    let hls: any = null;
    let cancelled = false;
    let netRetries = 0;
    let mediaRetries = 0;
    let watchdogInterval: NodeJS.Timeout | null = null;
    let refreshInterval: NodeJS.Timeout | null = null;

    const forcePlayWithSound = () => {
      video.muted = false;
      video.volume = 1.0;
      const p = video.play();
      if (p !== undefined) {
        p.catch(() => {
          // Respect des politiques d'autoplay restrictives des navigateurs mobiles / Smart TV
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
      }
    };

    // 2. Sélection automatique de la stratégie de lecture (Native vs hls.js vs Fallback)
    (async () => {
      const caps = detectCapabilities(video);

      if (!isHls || caps.nativeHls) {
        video.src = url;
        forcePlayWithSound();
        return;
      }

      if (caps.mediaSource) {
        try {
          const Hls = (await import("hls.js")).default;
          if (cancelled) return;
          if (Hls.isSupported()) {
            hls = new Hls({
              enableWorker: true,
              lowLatencyMode: false,
              liveSyncDurationCount: 10, // Double Buffer : 10 secondes d'avance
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
                try { hls.startLoad(); } catch {}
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

            return;
          }
        } catch {
          // Fallback vers natif si hls.js échoue au chargement du module
        }
      }

      // Fallback final universel
      video.src = url;
      forcePlayWithSound();
    })();

    return () => {
      cancelled = true;
      if (watchdogInterval) clearInterval(watchdogInterval);
      if (refreshInterval) clearInterval(refreshInterval);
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
        // @ts-ignore
        webkit-playsinline="true"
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
