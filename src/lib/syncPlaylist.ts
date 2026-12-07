import { replacePlaylistChannels, replaceXtreamItems } from "@/lib/db";
import { parseM3u } from "@/lib/m3u";
import { fetchText } from "@/lib/fetchPlaylist";
import { fetchXtreamCatalog, type XtreamCfg } from "@/lib/xtream";

export interface SyncStats { channels: number; movies: number; series: number; warnings: string[]; }

export async function syncPlaylist(p: {
  id: number; type: string; url: string | null; server: string | null;
  username: string | null; password: string | null; raw: string | null;
}): Promise<SyncStats> {
  if (p.type === "api") {
    const cfg: XtreamCfg = { server: (p.server ?? "").trim(), username: (p.username ?? "").trim(), password: (p.password ?? "").trim() };
    const cat = await fetchXtreamCatalog(cfg);
    const warnings = [...cat.warnings];
    // Une liste vide venant d'un échec ne doit pas effacer l'ancien catalogue : on ne remplace que ce qui a été reçu.
    if (cat.live.length > 0 || !warnings.some((w) => w.startsWith("Chaînes"))) {
      await replacePlaylistChannels(p.id, cat.live.map((c) => ({ name: c.name, logo: c.logo, group: c.group, url: c.url })));
    }
    if (cat.movies.length > 0 || !warnings.some((w) => w.startsWith("Films"))) await replaceXtreamItems(p.id, "movie", cat.movies);
    if (cat.series.length > 0 || !warnings.some((w) => w.startsWith("Séries"))) await replaceXtreamItems(p.id, "series", cat.series);
    return { channels: cat.live.length, movies: cat.movies.length, series: cat.series.length, warnings };
  }
  const raw = p.type === "url" ? await fetchText((p.url ?? "").trim()) : p.raw ?? "";
  const channels = parseM3u(raw, p.id);
  if (channels.length === 0) throw new Error("Aucune chaîne trouvée dans cette liste M3U.");
  await replacePlaylistChannels(p.id, channels.map((c) => ({ name: c.name, logo: c.logo, group: c.group, url: c.url })));
  return { channels: channels.length, movies: 0, series: 0, warnings: [] };
}
