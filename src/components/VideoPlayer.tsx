"use client";
import { useEffect, useRef, useState } from "react";

const BAD_BROWSER_EXT = ["mkv", "avi", "wmv", "flv", "ts"];

export default function VideoPlayer({ url, poster, hls: isHls = false, ext, nextId }: { url: string; poster?: string; hls?: boolean; ext?: string; nextId?: string | null }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [loading, setLoading] = useState(true);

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

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    setLoading(true);

    video.muted = false;
    video.volume = 1.0;

    let hls: any = null;
    let cancelled = false;
    let watchdogInterval: NodeJS.Timeout | null = null;
    let refreshInterval: NodeJS.Timeout | null = null;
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

    // Système de rechargement anti-cache forcé si le chargement dépasse 5 secondes (anti-écran noir)
    reloadTimeout = setTimeout(() => {
      if (video && video.readyState < 2 && !cancelled) {
        const sep = url.includes("?") ? "&" : "?";
        const antiCacheUrl = `${url}${sep}t=${Date.now()}`;
        if (hls) {
          hls.loadSource(antiCacheUrl);
        } else {
          video.src = antiCacheUrl;
          forcePlay();
        }
      }
    }, 5000);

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
          // Injection d'en-têtes imitant un lecteur natif ou Smart TV pour contourner les blocages sport/flux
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
        } catch {}
      });

      hls.loadSource(url);
      hls.attachMedia(video);

      // Actualisation forcée en arrière-plan toutes les 5 secondes
      refreshInterval = setInterval(() => {
        if (hls && !cancelled) {
          try { hls.startLoad(); } catch {}
        }
      }, 5000);

      // Watchdog anti-freeze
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
      if (reloadTimeout) clearTimeout(reloadTimeout);
      video.removeEventListener("playing", handlePlaying);
      hls?.destroy();
      video.pause();
      video.removeAttribute("src");
      video.load();
    };
  }, [url, isHls]);

  return (
    <div className="relative h-full w-full bg-black flex items-center justify-center overflow-hidden select-none">
      <video
        ref={videoRef}
        controls={false}
        autoPlay
        playsInline
        crossOrigin="anonymous"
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
      {loading && (
        <div className="absolute inset-0 z-20 flex flex-col items-center justify-center bg-black/90 gap-3">
          <div className="h-10 w-10 animate-spin rounded-full border-4 border-brand-500 border-t-transparent"></div>
          <p className="text-sm font-semibold text-zinc-300 animate-pulse">Connexion à la chaîne en direct en cours…</p>
        </div>
      )}
    </div>
  );
}
