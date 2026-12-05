"use client";
import { useEffect, useRef } from "react";

export default function VideoPlayer({ url, poster }: { url: string; poster?: string }) {
  const videoRef = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    let hls: any = null;
    let cancelled = false;
    (async () => {
      if (video.canPlayType("application/vnd.apple.mpegurl")) {
        video.src = url; // Safari natif
        return;
      }
      const Hls = (await import("hls.js")).default; // import dynamique : hls.js uniquement côté client
      if (cancelled) return;
      if (Hls.isSupported()) {
        hls = new Hls();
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
  }, [url]);

  return (
    <video
      ref={videoRef}
      controls
      autoPlay
      playsInline
      poster={poster}
      className="aspect-video w-full rounded-xl bg-black"
    />
  );
}
