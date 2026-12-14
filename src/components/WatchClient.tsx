"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import VideoPlayer from "./VideoPlayer";

export default function WatchClient({
  url, title, kind, backHref,
}: {
  url: string; title: string; kind: string; ext?: string; prevId: string | null; nextId: string | null; backHref: string;
  isClient: boolean; subscriptionExpiresAt: string | null; channelCacheScope: string;
}) {
  const router = useRouter();

  useEffect(() => {
    try {
      sessionStorage.setItem("snot_returned_menu", "true");
    } catch {}
  }, []);

  return (
    <div className="fixed inset-0 z-50 bg-black flex items-center justify-center overflow-hidden w-screen h-screen">
      <VideoPlayer url={url} hls={kind === "live"} />
      <button
        onClick={() => router.push(backHref)}
        className="absolute top-4 right-4 z-[60] rounded-full bg-zinc-900/80 border border-zinc-700 px-4 py-2 text-sm font-bold text-white hover:bg-zinc-800 focus:outline-none focus:ring-2 focus:ring-brand-500"
      >
        ✕ Fermer
      </button>
    </div>
  );
}
