"use client";
import { useEffect, useRef, useState } from "react";

// hls=true : chaîne en direct (HLS). Sinon : fichier vidéo direct (films, épisodes) lu par le navigateur.
export default function VideoPlayer({ url, poster, hls: isHls = false }: { url: string; poster?: string; hls?: boolean }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    setError(null);
    let hls: any = null;
    let cancelled = false;
    (async () => {
      if (!isHls || video.canPlayType("application/vnd.apple.mpegurl")) {
        video.src = url; // lecture native (fichier direct, ou HLS sur Safari)
        return;
      }
      const Hls = (await import("hls.js")).default; // import dynamique : hls.js uniquement côté client
      if (cancelled) return;
      if (Hls.isSupported()) {
        hls = new Hls({
          enableWorker: true, // Déchargement du parsing pour soulager le processeur (délégation Web Worker)
          lowLatencyMode: true,
          liveSyncDurationCount: 2,
          liveMaxLatencyDurationCount: 6,
          maxLiveSyncPlaybackRate: 1.5,
          maxBufferSize: 50 * 1024 * 1024, // Tampon mémoire fixé à 50 Mo
          maxBufferLength: 15,
          maxMaxBufferLength: 30,
          backBufferLength: 10,
          fragLoadingTimeOut: 10000,
          manifestLoadingTimeOut: 10000,
        });

        hls.on(Hls.Events.ERROR, (_e: unknown, data: any) => {
          if (data?.fatal) {
            switch (data.type) {
              case Hls.ErrorTypes.NETWORK_ERROR:
                // Gestion de l'expiration du jeton (403/410) : rafraîchissement automatique de la lecture
                if (data.response?.code === 403 || data.response?.code === 410) {
                  setTimeout(() => {
                    if (!cancelled) window.location.reload();
                  }, 1500);
                } else {
                  hls.startLoad();
                }
                break;
              case Hls.ErrorTypes.MEDIA_ERROR:
                hls.recoverMediaError();
                break;
              default:
                setError("Ce flux est indisponible pour le moment.");
                break;
            }
          }
        });

        hls.loadSource(url);
        hls.attachMedia(video);
      } else {
        video.src = url; // dernier recours
      }
    })();
    return () => {
      cancelled = true;
      hls?.destroy();
    };
  }, [url, isHls]);

  return (
    <div>
      <video
        ref={videoRef}
        controls
        autoPlay
        playsInline
        poster={poster}
        onError={() => setError("Impossible de lire cette vidéo.")}
        className="aspect-video w-full rounded-xl bg-black shadow-2xl"
      />
      {error && <p className="mt-2 text-sm text-red-400">{error}</p>}
    </div>
  );
}
