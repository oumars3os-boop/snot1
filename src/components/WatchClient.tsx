"use client";

import Link from "next/link";
import { useEffect } from "react";
import { useRouter } from "next/navigation";
import VideoPlayer from "./VideoPlayer";

export default function WatchClient({
  url, title, kind, ext, prevId, nextId, backHref,
}: {
  url: string; title: string; kind: string; ext?: string; prevId: string | null; nextId: string | null; backHref: string;
}) {
  const router = useRouter();
  const go = (id: string | null) => id && router.push(`/watch/${encodeURIComponent(id)}`);

  // Mémorise la dernière chaîne regardée pour la reprise automatique au démarrage
  useEffect(() => {
    try {
      const pathname = window.location.pathname;
      const m = pathname.match(/\/watch\/(.+)/);
      if (m && m[1]) {
        const watchId = decodeURIComponent(m[1]);
        localStorage.setItem("snot_last_watched", watchId);
      }
    } catch {
      // Ignorer
    }
  }, []);

  // Pré-charge la chaîne suivante/précédente pour un zapping instantané
  useEffect(() => {
    if (prevId) router.prefetch(`/watch/${encodeURIComponent(prevId)}`);
    if (nextId) router.prefetch(`/watch/${encodeURIComponent(nextId)}`);
  }, [prevId, nextId, router]);

  function handleBack() {
    try {
      sessionStorage.setItem("snot_returned_menu", "true");
    } catch {
      // Ignorer
    }
  }

  const btn = "rounded-lg border border-zinc-800 px-3 py-2 text-sm disabled:opacity-40 hover:bg-zinc-900";
  return (
    <div>
      <VideoPlayer url={url} hls={kind === "live"} ext={ext} />
      <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
        <h1 className="min-w-0 flex-1 truncate text-lg font-semibold">{title}</h1>
        <div className="flex gap-2">
          <Link href={backHref} onClick={handleBack} className="rounded-lg bg-brand-600 px-4 py-2 text-sm font-semibold text-white hover:bg-brand-500">
            ← Retour au menu
          </Link>
          {kind === "live" && (
            <>
              <button disabled={!prevId} onClick={() => go(prevId)} className={btn}>Précédente</button>
              <button disabled={!nextId} onClick={() => go(nextId)} className={btn}>Suivante</button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
