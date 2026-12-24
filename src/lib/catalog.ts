import type { Channel } from "./channels";
import {
  catalogCounts, getChannelRow, getXtreamItemWithPlaylist, isChannelAllowedForClient,
  listAllChannelsFlat, listChannelGroups, listXtreamGroups, neighborChannels, queryChannelsPage, queryXtreamPage,
} from "./db";
import { imgSrc } from "./stream";
import { buildEpisodeUrl, buildMovieUrl, fetchSeriesInfo, type SeriesDetail, type XtreamCfg } from "./xtream";

export type { Channel } from "./channels";
export const PAGE_SIZE = 48;
export const DEFAULT_CHANNEL_LIMIT = 20000;

type U = { id: number; role: string } | null | undefined;
export interface PageResult<T> { items: T[]; total: number; page: number; pages: number; groups: string[]; }
export interface ChannelLite { id: string; name: string; logo?: string; group?: string; }
export interface VodLite { id: string; title: string; logo?: string; group?: string; year?: string; }
export interface PageOpts { q?: string; group?: string; page?: number; limit?: number; }

const pageOf = (o: PageOpts, total: number, defaultLimit = PAGE_SIZE) => {
  const limit = o.limit && o.limit > 0 ? o.limit : defaultLimit;
  const pages = Math.max(1, Math.ceil(total / limit));
  return { page: Math.min(Math.max(1, Math.floor(o.page || 1)), pages), pages };
};
// Seuls les comptes clients sont filtrés par leurs autorisations explicites.
const clientId = (u: U) => u?.role === "admin" ? null : u?.role === "client" ? u.id : -1;

/** Chaînes visibles (recherche, groupe, pagination faits en base : rapide même avec 20 000 chaînes). */
export async function pageChannels(user: U, o: PageOpts): Promise<PageResult<ChannelLite>> {
  const cid = clientId(user);
  const q = (o.q ?? "").trim();
  const group = (o.group ?? "").trim();
  const limit = o.limit && o.limit > 0 ? o.limit : DEFAULT_CHANNEL_LIMIT;
  const first = await queryChannelsPage({ clientId: cid, q, group, limit, offset: 0 });
  const { page, pages } = pageOf(o, first.total, limit);
  const [res, groups] = await Promise.all([
    page === 1 ? Promise.resolve(first) : queryChannelsPage({ clientId: cid, q, group, limit, offset: (page - 1) * limit }),
    listChannelGroups(cid),
  ]);
  // Les logos en http:// passent par le relais d'images signé (le navigateur bloque le contenu mixte).
  const items = res.items.map((c) => ({ ...c, logo: imgSrc(c.logo) }));
  return { items, total: first.total, page, pages, groups };
}

async function pageXtream(kind: "movie" | "series", o: PageOpts): Promise<PageResult<VodLite>> {
  const q = (o.q ?? "").trim();
  const group = (o.group ?? "").trim();
  const limit = o.limit && o.limit > 0 ? Math.min(o.limit, 500) : PAGE_SIZE;
  const first = await queryXtreamPage(kind, { q, group, limit, offset: 0 });
  const { page, pages } = pageOf(o, first.total, limit);
  const [res, groups] = await Promise.all([
    page === 1 ? Promise.resolve(first) : queryXtreamPage(kind, { q, group, limit, offset: (page - 1) * limit }),
    listXtreamGroups(kind),
  ]);
  return { items: res.items, total: first.total, page, pages, groups };
}
export const pageMovies = (o: PageOpts) => pageXtream("movie", o);
export const pageSeries = (o: PageOpts) => pageXtream("series", o);
export { catalogCounts };

// Toutes les chaînes avec leur URL : réservé à l'administration (sélection par client).
export async function getAllChannels(): Promise<Channel[]> {
  return listAllChannelsFlat();
}

const cfgOf = (r: { server: string; username: string; password: string }): XtreamCfg => ({ server: r.server, username: r.username, password: r.password });

export interface SeriesPageData { id: string; title: string; logo?: string; detail: SeriesDetail; providerError?: string; }

/** Page d'une série : infos + saisons + épisodes (les liens de lecture se fabriquent sans nouvel appel au fournisseur). */
export async function getSeriesPage(seriesWatchId: string): Promise<SeriesPageData | null> {
  const [, pid, sid] = seriesWatchId.split("::");
  const row = await getXtreamItemWithPlaylist("series", pid ? Number(pid) : null, sid ?? pid);
  if (!row) return null;
  try {
    const detail = await fetchSeriesInfo(cfgOf(row), row.item_id);
    return { id: seriesWatchId, title: detail.name || row.name, logo: detail.cover || row.logo || undefined, detail };
  } catch (e: any) {
    return { id: seriesWatchId, title: row.name, logo: row.logo || undefined, detail: { seasons: [] }, providerError: e?.message ?? "erreur" };
  }
}

export const episodeWatchId = (pid: number | string, sid: string, ep: { id: string; ext: string; season: number; num: number }) =>
  `ep::${pid}::${sid}::${ep.id}::${ep.ext}::${ep.season}::${ep.num}`;

export interface Resolved {
  url: string; title: string; kind: "live" | "movie" | "episode"; ext?: string;
  backHref: string; prevId?: string | null; nextId?: string | null;
}

/** Retrouve ce qu'il faut lire. Retourne null si introuvable ou non autorisé (→ 404). */
export async function resolveWatch(watchId: string, user: U): Promise<Resolved | null> {
  // Chaîne en direct : "<playlist>::<index>"
  const live = /^(\d+)::(\d+)$/.exec(watchId);
  if (live) {
    const pid = Number(live[1]), idx = Number(live[2]);
    const row = await getChannelRow(pid, idx);
    if (!row) return null;
    const cid = clientId(user);
    if (cid && !(await isChannelAllowedForClient(cid, row.url))) return null;
    const nb = await neighborChannels(cid, pid, idx);
    return { url: row.url, title: row.name, kind: "live", backHref: "/", prevId: nb.prev, nextId: nb.next };
  }
  // Film : "movie::<playlist>::<id>" (ancien format "movie::<id>" accepté)
  if (watchId.startsWith("movie::")) {
    const parts = watchId.split("::");
    const itemId = parts.length >= 3 ? parts[2] : parts[1];
    const row = await getXtreamItemWithPlaylist("movie", parts.length >= 3 ? Number(parts[1]) : null, itemId);
    if (!row) return null;
    const ext = row.ext || "mp4";
    return { url: buildMovieUrl(cfgOf(row), row.item_id, ext), title: row.name, kind: "movie", ext, backHref: "/movies" };
  }
  // Épisode : "ep::<playlist>::<série>::<épisode>::<ext>::<saison>::<numéro>"
  if (watchId.startsWith("ep::")) {
    const [, pid, sid, epId, ext = "mp4", season, num] = watchId.split("::");
    const row = await getXtreamItemWithPlaylist("series", Number(pid), sid);
    if (!row || !epId) return null;
    const label = season && num ? ` — S${season} E${num}` : "";
    return {
      url: buildEpisodeUrl(cfgOf(row), epId, ext), title: `${row.name}${label}`, kind: "episode", ext,
      backHref: `/series/${encodeURIComponent(`series::${pid}::${sid}`)}`,
    };
  }
  return null;
}
