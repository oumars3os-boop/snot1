"use client";
import { useRouter } from "next/navigation";
import VideoPlayer from "./VideoPlayer";

export default function WatchClient({
  url, title, kind, navIds, currentId,
}: {
  url: string;
  title: string;
  kind: string;
  navIds: string[];
  currentId: string | null;
}) {
  const router = useRouter();
  const idx = currentId ? navIds.indexOf(currentId) : -1;
  const prev = idx > 0 ? navIds[idx - 1] : null;
  const next = idx >= 0 && idx < navIds.length - 1 ? navIds[idx + 1] : null;

  return (
    <div>
      <VideoPlayer url={url} hls={kind === "live"} />
      <div className="mt-4 flex items-center justify-between gap-3">
        <h1 className="truncate text-lg font-semibold">{title}</h1>
        {kind === "live" && (
          <div className="flex gap-2">
            <button
              disabled={!prev}
              onClick={() => prev && router.push(`/watch/${encodeURIComponent(prev)}`)}
              className="rounded-lg border border-zinc-800 px-3 py-2 text-sm disabled:opacity-40 hover:bg-zinc-900"
            >
              ← Précédente
            </button>
            <button
              disabled={!next}
              onClick={() => next && router.push(`/watch/${encodeURIComponent(next)}`)}
              className="rounded-lg border border-zinc-800 px-3 py-2 text-sm disabled:opacity-40 hover:bg-zinc-900"
            >
              Suivante →
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
