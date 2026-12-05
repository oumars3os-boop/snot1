import type { Channel } from "./channels";
import { filterAllowedChannels } from "./channels";
import { listPlaylists, listPlaylistChannels, listXtreamItems, getClientChannelUrls, getPlaylist } from "./db";
import { buildMovieUrl, buildEpisodeUrl, type XtreamCfg, type XtreamItem } from "./xtream";

export type { Channel } from "./channels";
export { filterAllowedChannels };

export interface VodItem { id: string; title: string; logo?: string; group?: string; year?: string; url: string; kind: "movie" | "episode"; }

export async function getAllChannels(): Promise<Channel[]> {
  const playlists = (await listPlaylists()).filter((p) => p.active);
  const all: Channel[] = [];
  for (const p of playlists) {
    if (p.type === "api") {
      // live Xtream : reconstruit depuis xtream_items? non, le live vient du get.php; on stocke les channels M3U parsés au sync
      const rows = await listPlaylistChannels(p.id);
      for (const r of rows) all.push({ id: `${p.id}::${r.idx}`, name: r.name, logo: r.logo ?? undefined, group: r.group ?? undefined, url: r.url });
    } else {
      const rows = await listPlaylistChannels(p.id);
      for (const r of rows) all.push({ id: `${p.id}::${r.idx}`, name: r.name, logo: r.logo ?? undefined, group: r.group ?? undefined, url: r.url });
    }
  }
  return all;
}

export async function getChannelsForUser(user: { id: number; role: string }): Promise<Channel[]> {
  const all = await getAllChannels();
  if (user.role === "admin") return all;
  const allowed = new Set(await getClientChannelUrls(user.id));
  return filterAllowedChannels(all, allowed);
}

export async function getMovies(): Promise<VodItem[]> {
  const out: VodItem[] = [];
  for (const p of (await listPlaylists()).filter((x) => x.active && x.type === "api")) {
    const cfg: XtreamCfg = { server: p.server!, username: p.username!, password: p.password! };
    for (const it of await listXtreamItems(p.id, "movie")) {
      out.push({
        id: `movie::${it.item_id}`, title: it.name, logo: it.logo ?? undefined,
        group: it.group ?? undefined, year: it.year ?? undefined,
        url: buildMovieUrl(cfg, it.item_id, it.ext || "mp4"), kind: "movie",
      });
    }
  }
  return out;
}

export interface SeriesItem { id: string; title: string; logo?: string; group?: string; year?: string; }
export async function getSeries(): Promise<SeriesItem[]> {
  const out: SeriesItem[] = [];
  for (const p of (await listPlaylists()).filter((x) => x.active && x.type === "api")) {
    for (const it of await listXtreamItems(p.id, "series")) {
      out.push({ id: `series::${it.item_id}`, title: it.name, logo: it.logo ?? undefined, group: it.group ?? undefined, year: it.year ?? undefined });
    }
  }
  return out;
}

export async function getSeriesEpisodes(seriesWatchId: string): Promise<VodItem[]> {
  const itemId = seriesWatchId.replace(/^series::/, "");
  for (const p of (await listPlaylists()).filter((x) => x.active && x.type === "api")) {
    const items = await listXtreamItems(p.id, "series");
    if (items.some((i) => i.item_id === itemId)) {
      const cfg: XtreamCfg = { server: p.server!, username: p.username!, password: p.password! };
      const { fetchSeriesInfo } = await import("./xtream");
      const { episodes } = await fetchSeriesInfo(cfg, itemId);
      return episodes.map((e) => ({
        id: `ep::${itemId}::${e.id}`, title: e.title, url: e.url, kind: "episode",
      }));
    }
  }
  return [];
}

// Résout un id de watch ("<pid>::<idx>", "movie::<id>", "ep::<seriesId>::<epId>") en URL de flux.
export async function resolveWatchUrl(watchId: string): Promise<{ url: string; title: string; kind: string } | null> {
  if (watchId.startsWith("movie::")) {
    const itemId = watchId.slice("movie::".length);
    for (const p of (await listPlaylists()).filter((x) => x.active && x.type === "api")) {
      const items = await listXtreamItems(p.id, "movie");
      const it = items.find((i) => i.item_id === itemId);
      if (it) {
        const cfg: XtreamCfg = { server: p.server!, username: p.username!, password: p.password! };
        return { url: buildMovieUrl(cfg, it.item_id, it.ext || "mp4"), title: it.name, kind: "movie" };
      }
    }
    return null;
  }
  if (watchId.startsWith("ep::")) {
    const [, seriesId, epId] = watchId.split("::");
    for (const p of (await listPlaylists()).filter((x) => x.active && x.type === "api")) {
      const items = await listXtreamItems(p.id, "series");
      if (items.some((i) => i.item_id === seriesId)) {
        const cfg: XtreamCfg = { server: p.server!, username: p.username!, password: p.password! };
        const { fetchSeriesInfo } = await import("./xtream");
        const { episodes } = await fetchSeriesInfo(cfg, seriesId);
        const ep = episodes.find((e) => e.id === epId);
        if (ep) return { url: ep.url, title: ep.title, kind: "episode" };
      }
    }
    return null;
  }
  const m = /^(\d+)::(\d+)$/.exec(watchId);
  if (m) {
    const p = await getPlaylist(Number(m[1]));
    if (!p || !p.active) return null;
    const rows = await listPlaylistChannels(p.id);
    const row = rows.find((r) => r.idx === Number(m[2]));
    if (!row) return null;
    return { url: row.url, title: row.name, kind: "live" };
  }
  return null;
}

// Un client ne peut regarder une chaîne live que si son URL de flux est autorisée.
export async function canClientWatchChannel(user: { id: number; role: string }, watchId: string): Promise<boolean> {
  if (user.role === "admin") return true;
  const resolved = await resolveWatchUrl(watchId);
  if (!resolved || resolved.kind !== "live") return true; // films/séries globaux
  const allowed = new Set(await getClientChannelUrls(user.id));
  return allowed.has(resolved.url);
}

export type { XtreamItem };
