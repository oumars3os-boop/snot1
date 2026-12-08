"use client";
import { useEffect, useRef, useCallback } from "react";
import { useRouter } from "next/navigation";

const BAD_BROWSER_EXT = ["mkv", "avi", "wmv", "flv", "ts"];

export default function VideoPlayer({ url, poster, hls: isHls = false, ext, nextId }: { url: string; poster?: string; hls?: boolean; ext?: string; nextId?: string | null }) {
  const router = useRouter();
  const videoRef = useRef<HTMLVideoElement>(null);

  // Empêcher la pause sur les chaînes en direct
  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (isHls && (e.code === "Space" || e.key === " " || e.key === "MediaPlayPause" || e.key === "MediaPause")) {
        e.preventDefault();
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isHls]);

  const handleErrorReset = useCallback(() => {
    try {
      const failCount = Number(sessionStorage.getItem("snot_fail_count") || "0") + 1;
      sessionStorage.setItem("snot_fail_count", String(failCount));
      if (failCount >= 2 && nextId) {
        sessionStorage.setItem("snot_fail_count", "0");
        router.push(`/watch/${encodeURIComponent(nextId)}`);
      }
    } catch {}
  }, [nextId, router]);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;

    video.muted = false;
    video.volume = 1.0;

    let hls: any = null;
    let cancelled = false;
    let watchdogInterval: NodeJS.Timeout | null = null;
    let refreshInterval: NodeJS.Timeout | null = null;
    let failAttempts = 0;

    const forcePlay = () => {
      video.muted = false;
      video.volume = 1.0;
      const p = video.play();
      if (p !== undefined) {
        p.catch(() => {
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

    const initPlayer = async () => {
      if (!isHls) {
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

      const setupHlsInstance = () => {
        if (hls) {
          try { hls.destroy(); } catch {}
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
        });

        hls.on(Hls.Events.MANIFEST_PARSED, () => {
          forcePlay();
        });

        hls.on(Hls.Events.ERROR, (_e: unknown, data: any) => {
          if (!data?.fatal) return;

          // Interception des erreurs de décodage, #UnidentifiedEnd et blocages de buffer
          const errString = JSON.stringify(data);
          if (errString.includes("UnidentifiedEnd") || data.type === Hls.ErrorTypes.MEDIA_ERROR || data.details === Hls.ErrorDetails.BUFFER_STALLED_ERROR) {
            failAttempts++;
            if (failAttempts === 1) {
              // Étape 1 : Douce (recoverMediaError)
              try {
                hls.recoverMediaError();
                hls.startLoad();
              } catch {}
            } else if (failAttempts === 2) {
              // Étape 2 : Dure (Reconstruction complète de l'instance HLS)
              try {
                setupHlsInstance();
              } catch {}
            } else {
              // Étape 3 : Bascule vers la chaîne suivante
              handleErrorReset();
            }
          } else {
            try {
              hls.recoverMediaError();
              hls.startLoad();
            } catch {}
          }
        });

        hls.loadSource(url);
        hls.attachMedia(video);
      };

      setupHlsInstance();

      // Actualisation forcée en arrière-plan toutes les 5 secondes
      refreshInterval = setInterval(() => {
        if (hls && !cancelled) {
          try { hls.startLoad(); } catch {}
        }
      }, 5000);

      // Watchdog anti-freeze (détecte si video.currentTime est figé)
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
            failAttempts++;
            if (failAttempts >= 3) {
              handleErrorReset();
            } else if (hls) {
              try {
                hls.recoverMediaError();
                hls.startLoad();
              } catch {
                setupHlsInstance();
              }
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

    // Optimisation mémoire WebView / Android stricte au démontage
    return () => {
      cancelled = true;
      if (watchdogInterval) clearInterval(watchdogInterval);
      if (refreshInterval) clearInterval(refreshInterval);
      if (hls) {
        try { hls.destroy(); } catch {}
      }
      if (video) {
        video.pause();
        video.removeAttribute("src");
        video.load();
      }
    };
  }, [url, isHls, handleErrorReset]);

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
        onPlay={(e) => {
          if (isHls && e.currentTarget.paused) {
            e.currentTarget.play().catch(() => {});
          }
        }}
        onError={() => {
          try {
            const failCount = Number(sessionStorage.getItem("snot_fail_count") || "0") + 1;
            sessionStorage.setItem("snot_fail_count", String(failCount));
            if (failCount >= 2 && nextId) {
              sessionStorage.setItem("snot_fail_count", "0");
              router.push(`/watch/${encodeURIComponent(nextId)}`);
            }
          } catch {}
        }}
        className="h-full w-full object-contain bg-black"
      />
    </div>
  );
}
