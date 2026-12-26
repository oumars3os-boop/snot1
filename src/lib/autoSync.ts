// Actualise les playlists (Xtream et URL M3U) toute seule. PLAYLIST_SYNC_HOURS=0 pour désactiver.
import { getPlaylist, listPlaylistsWithCounts } from "@/lib/db";
import { syncPlaylist } from "@/lib/syncPlaylist";

let started = false;
let running = false;

async function syncAll(): Promise<void> {
  if (running) return;
  running = true;
  try {
    for (const item of await listPlaylistsWithCounts()) {
      try {
        const p = await getPlaylist(Number(item.id));
        if (!p || p.type === "text" || Number((p as { active?: unknown }).active ?? 1) === 0) continue;
        const s = await syncPlaylist(p, { protect: true });
        console.log(`[Playlist] #${p.id} actualisée : ${s.channels} chaînes`);
      } catch (e: any) {
        console.error(`[Playlist] #${item.id} non actualisée : ${e?.message}`);
      }
    }
  } finally {
    running = false;
  }
}

export function startAutoSync(): void {
  const hours = Number(process.env.PLAYLIST_SYNC_HOURS ?? 6);
  if (started || !Number.isFinite(hours) || hours <= 0) return;
  started = true;
  setInterval(() => void syncAll().catch((e) => console.error("[Playlist]", e?.message)), hours * 3600_000).unref();
}
