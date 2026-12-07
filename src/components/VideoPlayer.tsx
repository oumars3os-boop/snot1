"use client";
import { useEffect, useRef, useState } from "react";

const BAD_BROWSER_EXT = ["mkv", "avi", "wmv", "flv", "ts"];

// hls=true : chaîne en direct (HLS). Sinon : fichier vidéo direct (films, épisodes) lu par le navigateur.
export default function VideoPlayer({ url, poster, hls: isHls = false, ext }: { url: string; poster?: string; hls?: boolean; ext?: string }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    setError(null);
    let hls: any = null;
    let cancelled = false;
    let netRetries = 0;
    let mediaRetries = 0;

    const forcePlay = () => {
      const p = video.play();
      if (p !== undefined) {
        p.catch(() => {
          // Si la politique du navigateur bloque la lecture avec son, lancer en muet pour garantir la vidéo immédiatement
          video.muted = true;
          video.play().catch(() => {});
        });
      }
    };

    (async () => {
      if (!isHls || video.canPlayType("application/vnd.apple.mpegurl")) {
        video.src = url; // lecture native (fichier direct, ou HLS sur Safari/iOS)
        forcePlay();
        return;
      }
      const Hls = (await import("hls.js")).default; // hls.js chargé seulement côté client
      if (cancelled) return;
      if (!Hls.isSupported()) {
        setError("Ce navigateur ne sait pas lire les flux en direct.");
        return;
      }
      hls = new Hls({
        enableWorker: true,
        liveSyncDurationCount: 3,
        liveMaxLatencyDurationCount: 10,
        maxBufferLength: 30,
        maxMaxBufferLength: 60,
        maxBufferSize: 60 * 1000 * 1000,
        backBufferLength: 20,
        manifestLoadingTimeOut: 15000,
        manifestLoadingMaxRetry: 3,
        levelLoadingMaxRetry: 3,
        fragLoadingTimeOut: 20000,
        fragLoadingMaxRetry: 4,
      });
      hls.on(Hls.Events.MANIFEST_PARSED, () => {
        forcePlay();
      });
      hls.on(Hls.Events.ERROR, (_e: unknown, data: any) => {
        if (!data?.fatal) return;
        if (data.type === Hls.ErrorTypes.NETWORK_ERROR && netRetries < 4) {
          netRetries++;
          setTimeout(() => !cancelled && hls?.startLoad(), 1000 * netRetries);
        } else if (data.type === Hls.ErrorTypes.MEDIA_ERROR && mediaRetries < 3) {
          mediaRetries++;
          hls.recoverMediaError();
        } else {
          setError("Cette chaîne est indisponible pour le moment (flux coupé ou refusé par le fournisseur).");
          hls.destroy();
        }
      });
      hls.loadSource(url);
      hls.attachMedia(video);
    })();

    return () => {
      cancelled = true;
      hls?.destroy();
      video.pause();
      video.removeAttribute("src");
      video.load();
    };
  }, [url, isHls]);

  const unsupported = !isHls && ext && BAD_BROWSER_EXT.includes(ext.toLowerCase());
  return (
    <div>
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
      {error && <p className="mt-2 text-sm text-red-400">{error}</p>}
    </div>
  );
}
