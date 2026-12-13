"use client";
import { useEffect, useRef, useState } from "react";
import type { NativePlaybackHeaders } from "@/lib/vlcNative";

export default function VideoPlayer({
  url,
  poster,
  hls: isHls = false,
  ext,
  muted = false,
  compact = false,
  nativePlayback = true,
  nativeHeaders,
  restartToken = 0,
  onNativePlaybackError,
  onNativePlaybackClosed,
}: {
  url: string;
  poster?: string;
  hls?: boolean;
  ext?: string;
  muted?: boolean;
  compact?: boolean;
  nativePlayback?: boolean;
  nativeHeaders?: NativePlaybackHeaders;
  restartToken?: number;
  onNativePlaybackError?: () => void;
  onNativePlaybackClosed?: () => void;
}) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [hasPlayed, setHasPlayed] = useState(false);
  const [nativeFailedUrl, setNativeFailedUrl] = useState<string | null>(null);
  const hasPlayedRef = useRef(false);
  const nativePlaybackErrorRef = useRef(onNativePlaybackError);
  const nativePlaybackClosedRef = useRef(onNativePlaybackClosed);
  nativePlaybackErrorRef.current = onNativePlaybackError;
  nativePlaybackClosedRef.current = onNativePlaybackClosed;

  useEffect(() => {
    setNativeFailedUrl(null);
  }, [url]);

  // Empêcher la pause sur les chaînes en direct (comportement de vraie TV)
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
    setError(null);
    setHasPlayed(false);
    hasPlayedRef.current = false;

    video.muted = muted;
    video.defaultMuted = muted;
    video.volume = muted ? 0 : 1;

    let hls: any = null;
    let cancelled = false;
    let netRetries = 0;
    let mediaRetries = 0;
    let stopNativePlayer: (() => Promise<void>) | null = null;
    const removeNativeListeners: Array<() => Promise<void>> = [];
    let retryTimeout: NodeJS.Timeout | null = null;
    let autoplayMuted = false;

    const startPlayback = () => {
      if (!muted && !autoplayMuted) {
        video.muted = false;
        video.volume = 1;
      }
      const p = video.play();
      if (p !== undefined) {
        p.catch(() => {
          if (!muted && !autoplayMuted) {
            autoplayMuted = true;
            video.muted = true;
            video.volume = 0;
            video.play().catch(() => {
              if (!cancelled) setError("Lecture bloquée par le navigateur. Touchez l'écran pour démarrer.");
            });
          } else if (!cancelled) {
            setError("Lecture bloquée par le navigateur. Touchez l'écran pour démarrer.");
          }
        });
      }
    };

    const handleEncrypted = () => {
      setError("Cette vidéo nécessite une licence DRM autorisée par son fournisseur.");
      setLoading(false);
    };
    video.addEventListener("encrypted", handleEncrypted);

    const unmuteAfterInteraction = () => {
      if (muted || !autoplayMuted) return;
      video.muted = false;
      video.volume = 1;
      const p = video.play();
      if (p) {
        p.then(() => {
          autoplayMuted = false;
        }).catch(() => {
          video.muted = true;
          video.volume = 0;
        });
      } else {
        autoplayMuted = false;
      }
    };
    window.addEventListener("pointerdown", unmuteAfterInteraction);
    window.addEventListener("keydown", unmuteAfterInteraction);

    const initPlayer = async () => {
      const { Capacitor } = await import("@capacitor/core");
      if (
        nativePlayback
        && nativeFailedUrl !== url
        && Capacitor.isNativePlatform()
        && Capacitor.getPlatform() === "android"
      ) {
        try {
          const { VlcPlayer } = await import("@/lib/vlcNative");
          const sessionId = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
          const closedListener = await VlcPlayer.addListener("closed", () => {
            if (!cancelled) nativePlaybackClosedRef.current?.();
          });
          removeNativeListeners.push(() => closedListener.remove());
          const errorListener = await VlcPlayer.addListener("playbackError", (event) => {
            if (cancelled || event.sessionId !== sessionId) return;
            setNativeFailedUrl(url);
            nativePlaybackErrorRef.current?.();
          });
          removeNativeListeners.push(() => errorListener.remove());
          stopNativePlayer = async () => {
            await new Promise<void>((resolve) => setTimeout(resolve, 300));
            await VlcPlayer.stop({ sessionId });
          };
          if (cancelled) {
            await Promise.all(removeNativeListeners.map((remove) => remove()));
            return;
          }
          await VlcPlayer.play({
            url: new URL(url, window.location.origin).toString(),
            sessionId,
            headers: {
              userAgent: navigator.userAgent,
              referer: window.location.href,
              ...nativeHeaders,
            },
          });
          if (cancelled) return;
          hasPlayedRef.current = true;
          setHasPlayed(true);
          setLoading(false);
          return;
        } catch (cause) {
          if (cancelled) return;
          console.warn("Le lecteur VLC natif n’a pas démarré ; bascule vers le lecteur Web.", cause);
          setNativeFailedUrl(url);
          nativePlaybackErrorRef.current?.();
          return;
        }
      }

      // Les URL signées du proxy masquent l'extension d'origine dans un jeton chiffré.
      // Le type HLS doit donc aussi venir du contexte de lecture, pas seulement de l'URL.
      const isM3u8 = isHls || /\.m3u8(?:[?#]|$)/i.test(url);
      if (!isM3u8) {
        video.src = url;
        startPlayback();
        return;
      }

      const Hls = (await import("hls.js")).default;
      if (cancelled) return;

      if (!Hls.isSupported()) {
        if (video.canPlayType("application/vnd.apple.mpegurl")) {
          video.src = url;
          startPlayback();
        } else {
          setError("Ce navigateur ne prend pas en charge la lecture HLS.");
          setLoading(false);
        }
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
        manifestLoadingTimeOut: 12000,
        manifestLoadingMaxRetry: 8,
        levelLoadingMaxRetry: 8,
        fragLoadingTimeOut: 15000,
        fragLoadingMaxRetry: 8,
      });

      hls.on(Hls.Events.MANIFEST_PARSED, () => {
        startPlayback();
      });

      hls.on(Hls.Events.FRAG_LOADED, () => {
        setLoading(false);
        setError(null);
      });

      hls.on(Hls.Events.ERROR, (_e: unknown, data: any) => {
        if (!data?.fatal) return;
        if (data.type === Hls.ErrorTypes.NETWORK_ERROR) {
          netRetries += 1;
          if (netRetries > 3) {
            setError("Le flux reste inaccessible après trois tentatives. Vérifiez la session ou la source.");
            setLoading(false);
            nativePlaybackErrorRef.current?.();
            return;
          }
          setError("Connexion interrompue, reconnexion au flux…");
          setLoading(false);
          if (retryTimeout) clearTimeout(retryTimeout);
          const delay = Math.min(15000, 1000 * 2 ** Math.min(netRetries - 1, 4));
          retryTimeout = setTimeout(() => {
            if (!cancelled && hls) hls.startLoad();
          }, delay);
          return;
        }
        if (data.type === Hls.ErrorTypes.MEDIA_ERROR && mediaRetries < 3) {
          mediaRetries++;
          hls.recoverMediaError();
          return;
        }
        setError(
          data.type === Hls.ErrorTypes.NETWORK_ERROR
            ? "Le flux HLS est inaccessible. Vérifiez la source et l'autorisation du fournisseur."
            : `Le flux ne peut pas être décodé (${String(data.details ?? "erreur inconnue")}).`
        );
        setLoading(false);
      });

      hls.loadSource(url);
      hls.attachMedia(video);
    };

    void initPlayer().catch((cause: unknown) => {
      if (cancelled) return;
      setError(cause instanceof Error ? cause.message : "Impossible de démarrer la lecture.");
      setLoading(false);
    });

    const handlePlaying = () => {
      hasPlayedRef.current = true;
      setHasPlayed(true);
      if (!poster) video.removeAttribute("poster");
      setLoading(false);
      setError(null);
    };
    const handleWaiting = () => {
      if (!hasPlayedRef.current) setLoading(true);
    };
    const handleMediaError = () => {
      if (!video.error) return;
      const message = video.error.code === MediaError.MEDIA_ERR_SRC_NOT_SUPPORTED
        ? `Format ou codec non pris en charge${ext ? ` (.${ext})` : ""}. Essayez un flux HLS (.m3u8) ou un navigateur compatible.`
        : `La lecture a échoué (code ${video.error.code}). Vérifiez le flux et réessayez.`;
      setError(message);
      setLoading(false);
    };
    video.addEventListener("playing", handlePlaying);
    video.addEventListener("waiting", handleWaiting);
    video.addEventListener("error", handleMediaError);

    return () => {
      cancelled = true;
      if (!compact && hasPlayedRef.current && video.videoWidth > 0 && video.videoHeight > 0) {
        try {
          const scale = Math.min(1, 640 / video.videoWidth);
          const canvas = document.createElement("canvas");
          canvas.width = Math.round(video.videoWidth * scale);
          canvas.height = Math.round(video.videoHeight * scale);
          const context = canvas.getContext("2d");
          context?.drawImage(video, 0, 0, canvas.width, canvas.height);
          if (context) video.poster = canvas.toDataURL("image/jpeg", 0.7);
        } catch (error) {
          console.debug("Impossible de conserver la dernière image du flux.", error);
        }
      }
      for (const remove of removeNativeListeners) {
        void remove().catch((cause: unknown) => {
          console.error("Impossible de retirer l’écouteur VLC.", cause);
        });
      }
      if (stopNativePlayer) {
        void stopNativePlayer().catch((cause: unknown) => {
          console.error("Impossible d’arrêter la session VLC.", cause);
        });
      }
      if (retryTimeout) clearTimeout(retryTimeout);
      video.removeEventListener("playing", handlePlaying);
      video.removeEventListener("waiting", handleWaiting);
      video.removeEventListener("error", handleMediaError);
      video.removeEventListener("encrypted", handleEncrypted);
      window.removeEventListener("pointerdown", unmuteAfterInteraction);
      window.removeEventListener("keydown", unmuteAfterInteraction);
      hls?.destroy();
      video.pause();
      video.removeAttribute("src");
      video.load();
    };
  }, [url, isHls, muted, nativePlayback, nativeFailedUrl, nativeHeaders, ext, restartToken]);

  return (
    <div className={`relative h-full w-full ${compact ? "bg-transparent" : "bg-black"} flex items-center justify-center overflow-hidden select-none`}>
      <video
        ref={videoRef}
        controls={false}
        autoPlay
        playsInline
        {...({ "webkit-playsinline": "true" } as Record<string, string>)}
        poster={poster}
        muted={muted}
        preload="auto"
        className={`h-full w-full object-contain ${compact && !hasPlayed ? "opacity-0" : "opacity-100"} ${compact ? "bg-transparent" : "bg-black"}`}
      />
      {loading && !error && !compact && (
        <div className="absolute inset-0 z-20 flex flex-col items-center justify-center bg-black/55 gap-3">
          <div className="h-10 w-10 animate-spin rounded-full border-4 border-brand-500 border-t-transparent"></div>
          <p className="text-sm font-semibold text-zinc-300 animate-pulse">Connexion à la vidéo en cours…</p>
        </div>
      )}
      {error && !compact && !hasPlayed && (
        <div className="absolute inset-0 z-30 flex flex-col items-center justify-center bg-black/95 p-6 text-center gap-2">
          <p className="text-base font-bold text-red-400">⚠️ {error}</p>
          <p className="text-xs text-zinc-400">Le flux doit être compatible et autorisé par le fournisseur.</p>
        </div>
      )}
      {error && (compact || hasPlayed) && (
        <div className="absolute bottom-2 left-2 z-30 max-w-[90%] rounded bg-black/75 px-2 py-1 text-[10px] text-amber-200">
          {error}
        </div>
      )}
    </div>
  );
}
