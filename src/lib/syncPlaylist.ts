import { listPlaylistChannels, listXtreamItems, replacePlaylistChannels, replaceXtreamItems } from "@/lib/db";
import { parseM3u } from "@/lib/m3u";
import { fetchText } from "@/lib/fetchPlaylist";
import { fetchXtreamCatalog, type XtreamCfg } from "@/lib/xtream";

export interface SyncStats { channels: number; movies: number; series: number; warnings: string[]; }

export async function syncPlaylist(p: {
  id: number; type: string; url: string | null; server: string | null;
  username: string | null; password: string | null; raw: string | null;
}, opts: { protect?: boolean } = {}): Promise<SyncStats> {
  // Protection : une liste vide (ou, en automatique, amputée de plus de moitié) ne remplace jamais l'ancienne.
  const keepLive = async (count: number) => {
    const before = (await listPlaylistChannels(p.id)).length;
    return before > 0 && (count === 0 || (Boolean(opts.protect) && count < before / 2));
  };
  const keepVod = async (kind: "movie" | "series", count: number) => {
    const before = (await listXtreamItems(p.id, kind)).length;
    return before > 0 && (count === 0 || (Boolean(opts.protect) && count < before / 2));
  };
  if (p.type === "api") {
    const cfg: XtreamCfg = { server: (p.server ?? "").trim(), username: (p.username ?? "").trim(), password: (p.password ?? "").trim() };
    const cat = await fetchXtreamCatalog(cfg);
    const warnings = [...cat.warnings];
    // Une liste vide venant d'un échec ne doit pas effacer l'ancien catalogue : on ne remplace que ce qui a été reçu.
    if (await keepLive(cat.live.length)) warnings.push("Chaînes : liste reçue incomplète, ancienne liste conservée.");
    else {
      await replacePlaylistChannels(p.id, cat.live.map((c) => ({ name: c.name, logo: c.logo, group: c.group, url: c.url })));
    }
    if (!(await keepVod("movie", cat.movies.length))) await replaceXtreamItems(p.id, "movie", cat.movies);
    if (!(await keepVod("series", cat.series.length))) await replaceXtreamItems(p.id, "series", cat.series);
    return { channels: cat.live.length, movies: cat.movies.length, series: cat.series.length, warnings };
  }
  const raw = p.type === "url" ? await fetchText((p.url ?? "").trim()) : p.raw ?? "";
  const channels = parseM3u(raw, p.id);
  if (channels.length === 0) throw new Error("Aucune chaîne trouvée dans cette liste M3U.");
  if (await keepLive(channels.length)) throw new Error("Liste reçue incomplète, ancienne liste conservée.");
  await replacePlaylistChannels(p.id, channels.map((c) => ({ name: c.name, logo: c.logo, group: c.group, url: c.url })));
  return { channels: channels.length, movies: 0, series: 0, warnings: [] };
}
