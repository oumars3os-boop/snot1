"use client";

import { useEffect, useRef, useState, useCallback } from "react";
import { isYouTubeUrl, getYouTubeEmbedUrl } from "@/lib/systemYouTube";

// @ts-ignore
declare module "mpegts.js";

export default function VideoPlayer({ url, poster, hls: isHls = false }: { url: string; poster?: string; hls?: boolean }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [channelStatus, setChannelStatus] = useState<string>("Connexion au flux...");

  const isYouTube = isYouTubeUrl(url);
  const embedUrl = isYouTube ? getYouTubeEmbedUrl(url) : null;

  const handleBack = useCallback(() => {
    if (window.history.length > 1) {
      window.history.back();
    } else {
      window.location.href = "/live";
    }
  }, []);

  // Gestion de la télécommande TV (D-Pad : Retour pour quitter, OK pour info/pause)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" || e.key === "Backspace" || e.keyCode === 8 || e.keyCode === 27) {
        e.preventDefault();
        handleBack();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [handleBack]);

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
    setChannelStatus("Analyse et initialisation du flux (Réserve 60s)...");

    video.muted = false;
    video.volume = 1.0;

    let hlsInstance: any = null;
    let mpegtsPlayer: any = null;
    let cancelled = false;

    const initPlayer = async () => {
      const lowerUrl = url.toLowerCase();
      const isTsStream = lowerUrl.includes(".ts") || lowerUrl.includes("type=ts");
      const isM3u8Stream = isHls || lowerUrl.includes(".m3u8");

      try {
        if (isTsStream) {
          // MPEG-TS avec mpegts.js
          // @ts-ignore
          const mpegts = (await import("mpegts.js")).default;
          if (cancelled) return;
          if (mpegts.getFeatureList().mseLivePlayback) {
            const player = mpegts.createPlayer({
              type: 'ts',
              isLive: true,
              url: url,
            }, {
              enableWorker: true,
              stashInitialSize: 1024 * 512,
              liveBufferLatencyChasing: true,
            });
            mpegtsPlayer = player;
            player.attachMediaElement(video);
            player.load();
            player.play().then(() => {
              setLoading(false);
              setChannelStatus("Lecture fluide en cours");
            }).catch(() => {
              video.muted = true;
              video.play().then(() => setLoading(false)).catch(() => {});
            });

            player.on(mpegts.Events.ERROR, (eventType: string, errorDetail: string) => {
              console.warn("[SnotVideo] Erreur MPEG-TS:", eventType, errorDetail);
              setError("Chaîne hors service ou flux MPEG-TS inaccessible.");
              setLoading(false);
            });
            return;
          }
        }

        if (isM3u8Stream) {
          // HLS avec hls.js (Réserve tampon visant 60s)
          const { default: Hls } = await import("hls.js");
          if (cancelled) return;

          if (Hls.isSupported()) {
            const hls = new Hls({
              enableWorker: true,
              lowLatencyMode: false,
              maxBufferLength: 60,          // Réserve visant 60s d'avance anti-coupure
              maxMaxBufferLength: 120,
              backBufferLength: 30,
              maxBufferSize: 64 * 1000 * 1000,
              liveSyncDurationCount: 3,
              fragLoadingTimeOut: 12000,
              manifestLoadingTimeOut: 10000,
              levelLoadingTimeOut: 10000,
            });
            hlsInstance = hls;

            hls.loadSource(url);
            hls.attachMedia(video);

            hls.on(Hls.Events.MANIFEST_PARSED, () => {
              setLoading(false);
              setChannelStatus("Lecture en direct (Tampon 60s actif)");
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
                console.warn("[SnotNetwork] Erreur réseau, reconnexion automatique HLS...");
                hls.startLoad();
                return;
              }
              if (data.type === Hls.ErrorTypes.MEDIA_ERROR) {
                hls.recoverMediaError();
                return;
              }
              setError("Chaîne hors service ou lien IPTV expiré.");
              setLoading(false);
            });
            return;
          }
        }

        // MP4 ou balise HTML5 native
        video.src = url;
        video.load();
        video.play().then(() => {
          setLoading(false);
          setChannelStatus("Lecture vidéo native");
        }).catch(() => {
          video.muted = true;
          video.play().then(() => setLoading(false)).catch(() => setLoading(false));
        });

      } catch (err: any) {
        console.error("[SnotVideo] Erreur d'initialisation du lecteur :", err);
        setError("Impossible de décoder ce flux. Chaîne potentiellement hors service.");
        setLoading(false);
      }
    };

    void initPlayer();

    const onPlaying = () => {
      setLoading(false);
      setError(null);
    };
    const onWaiting = () => {
      setLoading(true);
      setChannelStatus("Reconnexion / Rebuffering en cours...");
    };
    const onError = () => {
      setError("Cette chaîne est actuellement hors service ou injoignable.");
      setLoading(false);
    };

    video.addEventListener("playing", onPlaying);
    video.addEventListener("waiting", onWaiting);
    video.addEventListener("error", onError);

    return () => {
      cancelled = true;
      video.removeEventListener("playing", onPlaying);
      video.removeEventListener("waiting", onWaiting);
      video.removeEventListener("error", onError);
      hlsInstance?.destroy();
      if (mpegtsPlayer) {
        mpegtsPlayer.pause();
        mpegtsPlayer.unload();
        mpegtsPlayer.detachMediaElement();
        mpegtsPlayer.destroy();
      }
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
          title="Lecteur Vidéo YouTube"
        />
        <button
          onClick={handleBack}
          className="absolute top-4 left-4 z-50 rounded-xl bg-zinc-800/80 px-4 py-2 text-sm font-bold text-white backdrop-blur hover:bg-zinc-700"
        >
          ← Retour
        </button>
      </div>
    );
  }

  return (
    <div className="fixed inset-0 z-50 bg-black flex items-center justify-center overflow-hidden w-screen h-screen select-none">
      {/* Contrôles / Sélecteur Télécommande TV toujours accessibles */}
      <div className="absolute top-4 left-4 right-4 z-40 flex items-center justify-between pointer-events-none">
        <button
          onClick={handleBack}
          className="pointer-events-auto rounded-xl bg-zinc-900/90 border border-zinc-700 px-5 py-2.5 text-sm font-bold text-white shadow-lg backdrop-blur hover:bg-zinc-800 transition focus:ring-2 focus:ring-brand-500"
        >
          ← Retour (Télécommande)
        </button>
        <div className="pointer-events-auto rounded-xl bg-zinc-900/95 border border-zinc-700 px-4 py-2 text-xs font-semibold text-zinc-300 shadow-lg backdrop-blur flex items-center gap-2">
          <span className="h-2 w-2 rounded-full bg-emerald-500 animate-pulse"></span>
          <span>Réservoir Anti-Coupure (60s) · {channelStatus}</span>
        </div>
      </div>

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

      {loading && !error && (
        <div className="absolute inset-0 z-20 flex flex-col items-center justify-center bg-black/85 gap-3 pointer-events-none">
          <div className="h-10 w-10 animate-spin rounded-full border-4 border-brand-500 border-t-transparent"></div>
          <p className="text-sm font-semibold text-zinc-200 animate-pulse">Préchargement du réservoir 60s & initialisation du flux…</p>
          <p className="text-xs text-zinc-400">En direct, un tampon de 60s sécurise la lecture contre les coupures (ajoute ~60s de décalage de latence).</p>
        </div>
      )}

      {error && (
        <div className="absolute inset-0 z-30 flex flex-col items-center justify-center bg-black/95 p-6 text-center gap-4">
          <div className="rounded-2xl border border-red-500/35 bg-red-950/30 p-6 max-w-md w-full space-y-3">
            <p className="text-lg font-bold text-red-400">⚠️ Chaîne hors service</p>
            <p className="text-sm text-zinc-300">{error}</p>
            <div className="flex gap-3 justify-center pt-2">
              <button
                onClick={() => window.location.reload()}
                className="rounded-xl bg-brand-600 px-5 py-2.5 text-sm font-bold text-white shadow-lg hover:bg-brand-500 transition"
              >
                🔄 Réessayer
              </button>
              <button
                onClick={handleBack}
                className="rounded-xl bg-zinc-800 px-5 py-2.5 text-sm font-bold text-white shadow-lg hover:bg-zinc-700 transition"
              >
                ← Quitter
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
