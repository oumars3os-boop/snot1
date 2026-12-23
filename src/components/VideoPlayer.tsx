"use client";

import { useEffect, useRef, useState } from "react";
import { Capacitor } from "@capacitor/core";
import { isYouTubeUrl, getYouTubeEmbedUrl, SystemYouTube } from "@/lib/systemYouTube";

export default function VideoPlayer({ url, poster, hls: isHls = false }: { url: string; poster?: string; hls?: boolean }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const isYouTube = isYouTubeUrl(url);
  const embedUrl = isYouTube ? getYouTubeEmbedUrl(url) : null;

  async function launchInSystemYouTube() {
    if (Capacitor.isNativePlatform()) {
      try {
        await SystemYouTube.launch({ url });
      } catch (err) {
        console.error("Impossible de lancer l'application YouTube système", err);
      }
    } else {
      window.open(url, "_blank");
    }
  }

  useEffect(() => {
    if (isYouTube) {
      setLoading(false);
      setError(null);
      return;
    }

    const video = videoRef.current;
    if (!video || !url) return;

    setLoading(true);
    setError(null);

    video.muted = false;
    video.volume = 1.0;

    let hlsInstance: any = null;
    let cancelled = false;

    const initPlayer = async () => {
      const isM3u8 = url.toLowerCase().includes(".m3u8");
      if (!isHls || !isM3u8) {
        video.src = url;
        video.load();
        video.play().catch(() => {
          video.muted = true;
          video.play().catch(() => {});
        });
        return;
      }

      const { default: Hls } = await import("hls.js");
      if (cancelled) return;

      if (Hls.isSupported()) {
        const hls = new Hls({
          enableWorker: true,
          lowLatencyMode: false,
          maxBufferLength: 60,
          maxMaxBufferLength: 120,
          backBufferLength: 30,
          maxBufferSize: 50 * 1000 * 1000,
          liveSyncDurationCount: 3,
          fragLoadingTimeOut: 12000,
          manifestLoadingTimeOut: 10000,
          levelLoadingTimeOut: 10000,
          xhrSetup: function (xhr) {
            xhr.setRequestHeader("X-Requested-With", "com.canalplus.androidtv");
          },
        });
        hlsInstance = hls;

        hls.loadSource(url);
        hls.attachMedia(video);

        hls.on(Hls.Events.MANIFEST_PARSED, () => {
          setLoading(false);
          video.play().catch(() => {
            video.muted = true;
            video.play().catch(() => {});
          });
        });

        hls.on(Hls.Events.FRAG_LOADED, () => {
          setLoading(false);
        });

        hls.on(Hls.Events.ERROR, (_event: unknown, data: any) => {
          if (cancelled || !data?.fatal) return;
          if (data.type === Hls.ErrorTypes.NETWORK_ERROR) {
            hls.startLoad();
            return;
          }
          if (data.type === Hls.ErrorTypes.MEDIA_ERROR) {
            hls.recoverMediaError();
            return;
          }
          setError("Erreur de décodage ou flux indisponible.");
        });
      } else if (video.canPlayType("application/vnd.apple.mpegurl")) {
        video.src = url;
        video.load();
        video.play().catch(() => {});
      }
    };

    void initPlayer();

    const onPlaying = () => setLoading(false);
    const onWaiting = () => setLoading(true);
    video.addEventListener("playing", onPlaying);
    video.addEventListener("waiting", onWaiting);

    return () => {
      cancelled = true;
      video.removeEventListener("playing", onPlaying);
      video.removeEventListener("waiting", onWaiting);
      hlsInstance?.destroy();
      video.pause();
      video.removeAttribute("src");
      video.load();
    };
  }, [url, isHls, isYouTube]);

  if (isYouTube && embedUrl) {
    return (
      <div className="fixed inset-0 z-50 bg-black flex flex-col items-center justify-center overflow-hidden w-screen h-screen select-none">
        <iframe
          src={embedUrl}
          className="w-full h-full border-0 bg-black"
          allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
          allowFullScreen
          title="Lecteur YouTube Système"
        />
        <div className="absolute top-4 right-4 z-40 flex items-center gap-2">
          <button
            onClick={launchInSystemYouTube}
            className="flex items-center gap-2 rounded-xl border border-red-500/60 bg-red-600/90 px-4 py-2 text-xs font-bold text-white shadow-xl backdrop-blur-md hover:bg-red-700 focus:outline-none focus:ring-4 focus:ring-red-400"
          >
            ▶️ Lancer dans l'app YouTube système
          </button>
        </div>
      </div>
    );
  }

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
      <div className="absolute top-4 right-4 z-40 flex items-center gap-2">
        <button
          onClick={launchInSystemYouTube}
          className="flex items-center gap-2 rounded-xl border border-red-500/50 bg-zinc-900/90 px-3 py-1.5 text-xs font-bold text-white shadow-xl backdrop-blur-md hover:bg-zinc-800 focus:outline-none focus:ring-2 focus:ring-red-500"
          title="Basculer la vidéo vers l'application YouTube système"
        >
          ▶️ Ouvrir avec YouTube
        </button>
      </div>
      {loading && !error && (
        <div className="absolute inset-0 z-20 flex flex-col items-center justify-center bg-black/80 gap-3 pointer-events-none">
          <div className="h-10 w-10 animate-spin rounded-full border-4 border-brand-500 border-t-transparent"></div>
          <p className="text-sm font-semibold text-zinc-300 animate-pulse">Chargement haute vitesse (50 MB/s buffer)…</p>
        </div>
      )}
      {error && (
        <div className="absolute inset-0 z-30 flex flex-col items-center justify-center bg-black/95 p-6 text-center gap-2">
          <p className="text-base font-bold text-red-400">⚠️ {error}</p>
          <button onClick={() => window.location.reload()} className="rounded bg-white/10 px-4 py-2 text-white">Réessayer</button>
        </div>
      )}
    </div>
  );
}
