"use client";
import { useEffect, useRef, useState } from "react";

export default function VideoPlayer({ url, poster, hls: isHls = false }: { url: string; poster?: string; hls?: boolean }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [needsSoundTap, setNeedsSoundTap] = useState(false);

  useEffect(() => {
    const video = videoRef.current;
    if (!video || !url) return;

    let cancelled = false;
    let hls: any = null;
    let retryCount = 0;
    setLoading(true);
    setError(null);
    setNeedsSoundTap(false);
    video.pause();
    video.removeAttribute("src");
    video.load();
    video.muted = false;
    video.volume = 1;

    const play = async () => {
      if (cancelled) return;
      try {
        await video.play();
        setNeedsSoundTap(false);
      } catch {
        // Les WebView Android bloquent parfois l'autoplay avec son après une navigation.
        // On démarre muet pour ne pas laisser l'écran bloqué, puis l'utilisateur peut activer le son.
        if (cancelled) return;
        video.muted = true;
        try {
          await video.play();
          setNeedsSoundTap(true);
        } catch {
          setError("Lecture bloquée par le navigateur. Appuie sur Lecture pour démarrer.");
        }
      }
    };

    const init = async () => {
      // Un lien signé /api/stream?... ne contient plus .m3u8 : le type de contenu
      // (live) doit donc décider d'utiliser HLS, pas l'extension visible de l'URL.
      if (!isHls) {
        video.src = url;
        video.load();
        await play();
        return;
      }

      const { default: Hls } = await import("hls.js");
      if (cancelled) return;

      if (Hls.isSupported()) {
        hls = new Hls({
          enableWorker: true,
          lowLatencyMode: true,
          backBufferLength: 10,
          maxBufferLength: 8,
          maxMaxBufferLength: 16,
          maxBufferSize: 24 * 1000 * 1000,
          liveSyncDurationCount: 3,
          liveMaxLatencyDurationCount: 6,
          manifestLoadingTimeOut: 15000,
          manifestLoadingMaxRetry: 3,
          levelLoadingTimeOut: 15000,
          levelLoadingMaxRetry: 3,
          fragLoadingTimeOut: 20000,
          fragLoadingMaxRetry: 4,
          startFragPrefetch: true,
          capLevelToPlayerSize: true,
        });

        hls.on(Hls.Events.MANIFEST_PARSED, async () => {
          if (cancelled) return;
          setLoading(false);
          await play();
        });
        hls.on(Hls.Events.FRAG_LOADED, () => {
          if (!cancelled) setLoading(false);
        });
        hls.on(Hls.Events.ERROR, (_event: unknown, data: any) => {
          if (cancelled || !data?.fatal) return;
          if (data.type === Hls.ErrorTypes.NETWORK_ERROR && retryCount < 4) {
            retryCount += 1;
            hls?.startLoad();
            return;
          }
          if (data.type === Hls.ErrorTypes.MEDIA_ERROR && retryCount < 4) {
            retryCount += 1;
            hls?.recoverMediaError();
            return;
          }
          setLoading(false);
          setError(data.details ? `Flux indisponible (${data.details}).` : "Impossible de lire ce flux.");
        });
        hls.loadSource(url);
        hls.attachMedia(video);
        return;
      }

      // Safari / certains lecteurs Android savent lire HLS nativement.
      if (video.canPlayType("application/vnd.apple.mpegurl") || video.canPlayType("application/x-mpegURL")) {
        video.src = url;
        video.load();
        await play();
        return;
      }
      setLoading(false);
      setError("Ce lecteur ne prend pas en charge le format HLS sur cet appareil.");
    };

    const onPlaying = () => setLoading(false);
    const onWaiting = () => setLoading(true);
    const onError = () => {
      if (!cancelled && !hls) {
        setLoading(false);
        setError("Le flux vidéo est inaccessible ou dans un format non pris en charge.");
      }
    };
    video.addEventListener("playing", onPlaying);
    video.addEventListener("waiting", onWaiting);
    video.addEventListener("error", onError);
    void init().catch((cause) => {
      if (!cancelled) {
        setLoading(false);
        setError(cause instanceof Error ? cause.message : "Erreur d'initialisation du lecteur.");
      }
    });

    return () => {
      cancelled = true;
      video.removeEventListener("playing", onPlaying);
      video.removeEventListener("waiting", onWaiting);
      video.removeEventListener("error", onError);
      hls?.destroy();
      video.pause();
      video.removeAttribute("src");
      video.load();
    };
  }, [url, isHls]);

  return (
    <div className="fixed inset-0 z-50 flex h-screen w-screen items-center justify-center overflow-hidden bg-black select-none">
      <video ref={videoRef} controls autoPlay playsInline poster={poster} preload="auto" className="h-full w-full bg-black object-contain" />
      {loading && !error && (
        <div className="pointer-events-none absolute inset-0 z-20 flex flex-col items-center justify-center gap-3 bg-black/65">
          <div className="h-10 w-10 animate-spin rounded-full border-4 border-brand-500 border-t-transparent" />
          <p className="text-sm font-semibold text-zinc-200">Connexion au flux TV…</p>
        </div>
      )}
      {needsSoundTap && !error && (
        <button onClick={() => { const v = videoRef.current; if (v) { v.muted = false; v.volume = 1; setNeedsSoundTap(false); void v.play(); } }} className="absolute bottom-20 left-1/2 z-[65] -translate-x-1/2 rounded-xl border border-white/20 bg-zinc-900/95 px-5 py-3 text-sm font-bold text-white shadow-xl">
          🔊 Activer le son
        </button>
      )}
      {error && (
        <div className="absolute inset-0 z-[66] flex flex-col items-center justify-center gap-3 bg-black/90 p-6 text-center">
          <p className="max-w-xl text-base font-bold text-red-300">⚠️ {error}</p>
          <button onClick={() => window.location.reload()} className="rounded-xl bg-brand-600 px-5 py-3 text-sm font-bold text-white">Réessayer</button>
        </div>
      )}
    </div>
  );
}
