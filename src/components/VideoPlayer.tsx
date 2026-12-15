"use client";
import { useEffect, useRef, useState } from "react";
import videojs from "video.js";
import "video.js/dist/video-js.css";

export default function VideoPlayer({ url, poster, hls: isHls = false }: { url: string; poster?: string; hls?: boolean }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const playerRef = useRef<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!playerRef.current) {
      if (!videoRef.current) return;

      const videoElement = videoRef.current;
      const player = (playerRef.current = videojs(
        videoElement,
        {
          autoplay: true,
          controls: true,
          fluid: false,
          preload: "auto",
          playsinline: true,
          html5: {
            vhs: {
              overrideNative: true,
            },
          },
        },
        () => {
          setLoading(false);
        }
      ));

      if (player && url) {
        player.src({
          src: url,
          type: isHls ? "application/x-mpegURL" : "video/mp4",
        });

        const p = (player as any).play();
        if (p !== undefined) {
          p.catch(() => {
            try {
              (player as any).muted(true);
              (player as any).play().catch(() => {});
            } catch {}
          });
        }

        (player as any).on("error", () => {
          setError("Erreur de lecture du flux vidéo interne.");
        });
      }
    } else {
      const player = playerRef.current;
      if (player && url) {
        player.src({
          src: url,
          type: isHls ? "application/x-mpegURL" : "video/mp4",
        });
        try {
          (player as any).play().catch(() => {});
        } catch {}
      }
    }
  }, [url, isHls]);

  useEffect(() => {
    return () => {
      if (playerRef.current) {
        try {
          playerRef.current.dispose();
        } catch {}
        playerRef.current = null;
      }
    };
  }, []);

  return (
    <div className="fixed inset-0 z-50 bg-black flex items-center justify-center overflow-hidden w-screen h-screen select-none">
      <div data-vjs-player className="w-full h-full flex items-center justify-center bg-black">
        <video
          ref={videoRef}
          className="video-js vjs-big-play-centered w-full h-full object-contain"
          playsInline
        />
      </div>
      {loading && !error && (
        <div className="absolute inset-0 z-20 flex flex-col items-center justify-center bg-black/80 gap-3 pointer-events-none">
          <div className="h-10 w-10 animate-spin rounded-full border-4 border-brand-500 border-t-transparent"></div>
          <p className="text-sm font-semibold text-zinc-300 animate-pulse">Chargement du lecteur vidéo interne (VLS/Video.js)…</p>
        </div>
      )}
      {error && (
        <div className="absolute inset-0 z-30 flex flex-col items-center justify-center bg-black/95 p-6 text-center gap-2">
          <p className="text-base font-bold text-red-400">⚠️ {error}</p>
        </div>
      )}
    </div>
  );
}
