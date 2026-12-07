import type { Channel } from "./channels";
import { filterAllowedChannels } from "./channels";
import { listPlaylists, listPlaylistChannels, listXtreamItems, getClientChannelUrls, getPlaylist } from "./db";
import { buildMovieUrl, type XtreamCfg, type XtreamItem } from "./xtream";

export type { Channel } from "./channels";
export { filterAllowedChannels };

export interface VodItem { id: string; title: string; logo?: string; group?: string; year?: string; url: string; kind: "movie" | "episode"; }

let channelsCache: { data: Channel[]; timestamp: number } | null = null;
let moviesCache: { data: VodItem[]; timestamp: number } | null = null;
let seriesCache: { data: SeriesItem[]; timestamp: number } | null = null;
const CACHE_TTL = 5 * 60 * 1000; // 5 minutes de cache persistant en mémoire

export async function getAllChannels(): Promise<Channel[]> {
  const now = Date.now();
  if (channelsCache && now - channelsCache.timestamp < CACHE_TTL) {
    return channelsCache.data;
  }
  try {
    const playlists = (await listPlaylists().catch(() => [])).filter((p) => Number(p.active) !== 0);
    const results = await Promise.all(
      playlists.map(async (p) => {
        const rows = await listPlaylistChannels(p.id).catch(() => []);
        return rows.map((r): Channel => ({
          id: `${p.id}::${r.idx}`,
          name: r.name,
          logo: r.logo ?? undefined,
          group: r.group ?? undefined,
          url: r.url,
        }));
      })
    );
    const data = results.flat();
    channelsCache = { data, timestamp: now };
    return data;
  } catch {
    return channelsCache?.data ?? [];
  }
}

export async function getChannelsForUser(user?: { id: number; role: string } | null): Promise<Channel[]> {
  try {
    const all = await getAllChannels();
    if (!user || user.role === "admin") return all;
    const allowedUrls = await getClientChannelUrls(user.id).catch(() => []);
    const allowed = new Set(allowedUrls);
    const filtered = filterAllowedChannels(all, allowed);
    return filtered.length > 0 ? filtered : all;
  } catch {
    return [];
  }
}

export async function getMovies(): Promise<VodItem[]> {
  const now = Date.now();
  if (moviesCache && now - moviesCache.timestamp < CACHE_TTL) {
    return moviesCache.data;
  }
  try {
    const playlists = (await listPlaylists().catch(() => [])).filter((x) => Number(x.active) !== 0 && x.type === "api" && x.server && x.username && x.password);
    const results = await Promise.all(
      playlists.map(async (p) => {
        const cfg: XtreamCfg = { server: p.server!, username: p.username!, password: p.password! };
        const items = await listXtreamItems(p.id, "movie").catch(() => []);
        return items.map((it): VodItem => ({
          id: `movie::${it.item_id}`,
          title: it.name,
          logo: it.logo ?? undefined,
          group: it.group ?? undefined,
          year: it.year ?? undefined,
          url: buildMovieUrl(cfg, it.item_id, it.ext || "mp4"),
          kind: "movie",
        }));
      })
    );
    const data = results.flat();
    moviesCache = { data, timestamp: now };
    return data;
  } catch {
    return moviesCache?.data ?? [];
  }
}

export interface SeriesItem { id: string; title: string; logo?: string; group?: string; year?: string; }
export async function getSeries(): Promise<SeriesItem[]> {
  const now = Date.now();
  if (seriesCache && now - seriesCache.timestamp < CACHE_TTL) {
    return seriesCache.data;
  }
  try {
    const playlists = (await listPlaylists().catch(() => [])).filter((x) => Number(x.active) !== 0 && x.type === "api");
    const results = await Promise.all(
      playlists.map(async (p) => {
        const items = await listXtreamItems(p.id, "series").catch(() => []);
        return items.map((it): SeriesItem => ({
          id: `series::${it.item_id}`,
          title: it.name,
          logo: it.logo ?? undefined,
          group: it.group ?? undefined,
          year: it.year ?? undefined,
        }));
      })
    );
    const data = results.flat();
    seriesCache = { data, timestamp: now };
    return data;
  } catch {
    return seriesCache?.data ?? [];
  }
}

export async function getSeriesEpisodes(seriesWatchId: string): Promise<VodItem[]> {
  try {
    const itemId = seriesWatchId.replace(/^series::/, "");
    const playlists = (await listPlaylists().catch(() => [])).filter((x) => Number(x.active) !== 0 && x.type === "api" && x.server && x.username && x.password);
    for (const p of playlists) {
      const items = await listXtreamItems(p.id, "series").catch(() => []);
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
  } catch {
    return [];
  }
}

export async function resolveWatchUrl(watchId: string): Promise<{ url: string; title: string; kind: string } | null> {
  try {
    if (watchId.startsWith("movie::")) {
      const itemId = watchId.slice("movie::".length);
      const playlists = (await listPlaylists().catch(() => [])).filter((x) => Number(x.active) !== 0 && x.type === "api" && x.server && x.username && x.password);
      for (const p of playlists) {
        const items = await listXtreamItems(p.id, "movie").catch(() => []);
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
      const playlists = (await listPlaylists().catch(() => [])).filter((x) => Number(x.active) !== 0 && x.type === "api" && x.server && x.username && x.password);
      for (const p of playlists) {
        const items = await listXtreamItems(p.id, "series").catch(() => []);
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
      const p = await getPlaylist(Number(m[1])).catch(() => null);
      if (!p || Number(p.active) === 0) return null;
      const rows = await listPlaylistChannels(p.id).catch(() => []);
      const row = rows.find((r) => r.idx === Number(m[2]));
      if (!row) return null;
      return { url: row.url, title: row.name, kind: "live" };
    }
    return null;
  } catch {
    return null;
  }
}

export async function canClientWatchChannel(user: { id: number; role: string } | null | undefined, watchId: string): Promise<boolean> {
  try {
    if (!user || user.role === "admin") return true;
    const resolved = await resolveWatchUrl(watchId);
    if (!resolved || resolved.kind !== "live") return true;
    const allowed = new Set(await getClientChannelUrls(user.id).catch(() => []));
    return allowed.size === 0 || allowed.has(resolved.url);
  } catch {
    return true;
  }
}

export type { XtreamItem };
