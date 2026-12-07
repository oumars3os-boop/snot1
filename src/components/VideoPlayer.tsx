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
          maxBufferSize: 50 * 1024 * 1024, // Tampon mémoire fixé à 50 mégaoctets (50 Mo)
          maxBufferLength: 30,
          maxMaxBufferLength: 60,
          backBufferLength: 30,
        });
        hls.on(Hls.Events.ERROR, (_e: unknown, data: any) => {
          if (data?.fatal) setError("Ce flux est indisponible pour le moment.");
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
        className="aspect-video w-full rounded-xl bg-black"
      />
      {error && <p className="mt-2 text-sm text-red-400">{error}</p>}
    </div>
  );
}
