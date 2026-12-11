"use client";
import { useEffect, useRef, useState } from "react";

export default function VideoPlayer({ url, poster, hls: isHls = false, ext }: { url: string; poster?: string; hls?: boolean; ext?: string }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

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

    // Son actif automatiquement à 100% et non muet dès l'entrée dans le film/flux
    video.muted = false;
    video.volume = 1.0;

    let hls: any = null;
    let cancelled = false;
    let netRetries = 0;
    let mediaRetries = 0;
    let stopNativePlayer: (() => Promise<void>) | null = null;
    let removeNativeListener: (() => Promise<void>) | null = null;
    let watchdogInterval: NodeJS.Timeout | null = null;
    let refreshInterval: NodeJS.Timeout | null = null;
    let reloadTimeout: NodeJS.Timeout | null = null;

    const forcePlayWithSound = () => {
      video.muted = false;
      video.volume = 1.0;
      const p = video.play();
      if (p !== undefined) {
        p.catch((err) => {
          console.warn("Autoplay audio restriction:", err);
          // Sur Box Android TV / Décodeur / App native : pas de restriction autoplay.
          // Sur navigateur web standard : tentative de relance avec son actif.
          video.muted = false;
          video.volume = 1.0;
          video.play().catch(() => {});
        });
      }
    };

    // Détection de flux protégé par DRM (chiffrement)
    const handleEncrypted = () => {
      setError("Cette chaîne est protégée par un DRM et ne peut pas être lue.");
      setLoading(false);
    };
    video.addEventListener("encrypted", handleEncrypted);

    // Système de rechargement anti-cache forcé si le chargement dépasse 5 secondes (anti-écran noir)
    reloadTimeout = setTimeout(() => {
      if (video && video.readyState < 2 && !cancelled && !error) {
        const sep = url.includes("?") ? "&" : "?";
        const antiCacheUrl = `${url}${sep}t=${Date.now()}`;
        if (hls) {
          hls.loadSource(antiCacheUrl);
        } else {
          video.src = antiCacheUrl;
          forcePlayWithSound();
        }
      }
    }, 5000);

    const initPlayer = async () => {
      const { Capacitor } = await import("@capacitor/core");
      if (Capacitor.isNativePlatform() && Capacitor.getPlatform() === "android") {
        if (reloadTimeout) {
          clearTimeout(reloadTimeout);
          reloadTimeout = null;
        }
        const { VlcPlayer } = await import("@/lib/vlcNative");
        const listener = await VlcPlayer.addListener("closed", () => setLoading(false));
        removeNativeListener = () => listener.remove();
        stopNativePlayer = () => VlcPlayer.stop();
        if (cancelled) {
          await removeNativeListener();
          return;
        }
        await VlcPlayer.play({ url: new URL(url, window.location.origin).toString() });
        setLoading(false);
        return;
      }

      // Les URL signées du proxy masquent l'extension d'origine dans un jeton chiffré.
      // Le type HLS doit donc aussi venir du contexte de lecture, pas seulement de l'URL.
      const isM3u8 = isHls || /\.m3u8(?:[?#]|$)/i.test(url);
      if (!isM3u8) {
        video.src = url;
        forcePlayWithSound();
        return;
      }

      const Hls = (await import("hls.js")).default;
      if (cancelled) return;

      if (!Hls.isSupported()) {
        if (video.canPlayType("application/vnd.apple.mpegurl")) {
          video.src = url;
          forcePlayWithSound();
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
        manifestLoadingTimeOut: 10000,
        manifestLoadingMaxRetry: 10,
        levelLoadingMaxRetry: 10,
        fragLoadingTimeOut: 12000,
        fragLoadingMaxRetry: 10,
      });

      hls.on(Hls.Events.MANIFEST_PARSED, () => {
        setLoading(false);
        forcePlayWithSound();
      });

      hls.on(Hls.Events.FRAG_LOADED, () => {
        setLoading(false);
      });

      hls.on(Hls.Events.ERROR, (_e: unknown, data: any) => {
        if (!data?.fatal) return;
        if (data.type === Hls.ErrorTypes.NETWORK_ERROR && netRetries < 2) {
          netRetries++;
          hls.startLoad();
          return;
        }
        if (data.type === Hls.ErrorTypes.MEDIA_ERROR && mediaRetries < 2) {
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
              forcePlayWithSound();
            }
          }
        } else {
          stuckCount = 0;
          lastTime = video.currentTime;
        }
      }, 1000);
    };

    void initPlayer().catch((cause: unknown) => {
      if (cancelled) return;
      setError(cause instanceof Error ? cause.message : "Impossible de démarrer la lecture.");
      setLoading(false);
    });

    const handlePlaying = () => setLoading(false);
    const handleMediaError = () => {
      if (!video.error) return;
      const message = video.error.code === MediaError.MEDIA_ERR_SRC_NOT_SUPPORTED
        ? `Format ou codec non pris en charge${ext ? ` (.${ext})` : ""}. Essayez un flux HLS (.m3u8) ou un navigateur compatible.`
        : `La lecture a échoué (code ${video.error.code}). Vérifiez le flux et réessayez.`;
      setError(message);
      setLoading(false);
    };
    video.addEventListener("playing", handlePlaying);
    video.addEventListener("error", handleMediaError);

    return () => {
      cancelled = true;
      if (removeNativeListener) void removeNativeListener();
      if (stopNativePlayer) void stopNativePlayer();
      if (watchdogInterval) clearInterval(watchdogInterval);
      if (refreshInterval) clearInterval(refreshInterval);
      if (reloadTimeout) clearTimeout(reloadTimeout);
      video.removeEventListener("playing", handlePlaying);
      video.removeEventListener("error", handleMediaError);
      video.removeEventListener("encrypted", handleEncrypted);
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
        {...({ "webkit-playsinline": "true" } as Record<string, string>)}
        poster={poster}
        preload="auto"
        onPlay={(e) => {
          if (isHls && e.currentTarget.paused) {
            e.currentTarget.play().catch(() => {});
          }
        }}
        className="h-full w-full object-contain bg-black"
      />
      {loading && !error && (
        <div className="absolute inset-0 z-20 flex flex-col items-center justify-center bg-black/90 gap-3">
          <div className="h-10 w-10 animate-spin rounded-full border-4 border-brand-500 border-t-transparent"></div>
          <p className="text-sm font-semibold text-zinc-300 animate-pulse">Connexion à la vidéo en cours…</p>
        </div>
      )}
      {error && (
        <div className="absolute inset-0 z-30 flex flex-col items-center justify-center bg-black/95 p-6 text-center gap-2">
          <p className="text-base font-bold text-red-400">⚠️ {error}</p>
          <p className="text-xs text-zinc-400">Flux protégé ou indisponible pour le moment.</p>
        </div>
      )}
    </div>
  );
}
