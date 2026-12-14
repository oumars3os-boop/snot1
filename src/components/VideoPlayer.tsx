"use client";
import { useEffect, useRef, useState } from "react";
import { openInVlc } from "@/lib/vlc";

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

      hls = new Hls({
        enableWorker: true,
        lowLatencyMode: true,
        liveSyncDurationCount: 3,
        maxBufferLength: 15,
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
          setError("Le flux vidéo bloque sur cette Box TV.");
        }
      });

      hls.loadSource(url);
      hls.attachMedia(video);

      refreshInterval = setInterval(() => {
        if (hls && !cancelled) {
          try { hls.startLoad(); } catch {}
        }
      }, 5000);

      // Watchdog anti-freeze (si bloqué > 4s, affiche le bouton lecteur externe)
      let lastTime = 0;
      let stuckCount = 0;
      watchdogInterval = setInterval(() => {
        if (!video || video.paused || video.ended) return;
        if (video.currentTime === lastTime) {
          stuckCount++;
          if (stuckCount >= 4) {
            setError("Le navigateur de la Box TV ne parvient pas à décoder ce flux.");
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

      {/* Bouton de secours permanent anti-blocage Box Android TV */}
      <div className="absolute top-4 left-4 z-[60] flex items-center gap-3">
        <button
          onClick={() => openInVlc(url, "Diffusion TV")}
          className="rounded-xl bg-orange-600 border border-orange-500 px-4 py-2.5 text-xs sm:text-sm font-bold text-white shadow-2xl hover:bg-orange-500 focus:outline-none focus:ring-4 focus:ring-orange-500 animate-pulse flex items-center gap-2"
          title="Ouvrir dans le lecteur externe (Anti-Freeze Box TV)"
        >
          <span>🚀 Lancer dans le lecteur externe (VLC / MX Player)</span>
        </button>
      </div>

      {loading && !error && (
        <div className="absolute inset-0 z-20 flex flex-col items-center justify-center bg-black/80 gap-3">
          <div className="h-10 w-10 animate-spin rounded-full border-4 border-brand-500 border-t-transparent"></div>
          <p className="text-sm font-semibold text-zinc-300 animate-pulse">Connexion au flux vidéo…</p>
          <button
            onClick={() => openInVlc(url, "Diffusion TV")}
            className="mt-4 rounded-xl bg-orange-600 px-5 py-2.5 text-xs font-bold text-white hover:bg-orange-500"
          >
            📙 Ouvrir directement dans VLC (Anti-Blocage Box TV)
          </button>
        </div>
      )}
      {error && (
        <div className="absolute inset-0 z-30 flex flex-col items-center justify-center bg-black/95 p-6 text-center gap-4">
          <p className="text-base font-bold text-red-400">⚠️ {error}</p>
          <p className="text-xs text-zinc-400 max-w-md">
            Les navigateurs des box Android TV bloquent parfois certains codecs HLS lourds. Utilisez le lecteur externe matériel pour une lecture 100% fluide sans freeze.
          </p>
          <button
            onClick={() => openInVlc(url, "Diffusion TV")}
            className="rounded-xl bg-orange-600 px-6 py-3.5 text-sm font-bold text-white hover:bg-orange-500 shadow-xl"
          >
            🚀 Ouvrir dans le lecteur externe (Zéro Freeze)
          </button>
        </div>
      )}
    </div>
  );
}
