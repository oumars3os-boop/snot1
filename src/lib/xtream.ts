import type { Channel } from "./channels";

export interface XtreamCfg { server: string; username: string; password: string; }

function base(c: XtreamCfg): string {
  let s = (c.server ?? "").trim();
  if (!s) return "";
  if (!/^https?:\/\//i.test(s)) s = `http://${s}`;
  return s.replace(/\/+$/, "");
}

export function buildProviderPlaylistUrl(c: XtreamCfg): string {
  return `${base(c)}/get.php?username=${encodeURIComponent(c.username.trim())}&password=${encodeURIComponent(c.password.trim())}&type=m3u_plus&output=ts`;
}
export function buildApiUrl(c: XtreamCfg, action: string, extra = ""): string {
  return `${base(c)}/player_api.php?username=${encodeURIComponent(c.username.trim())}&password=${encodeURIComponent(c.password.trim())}&action=${action}${extra}`;
}
export function buildLiveUrl(c: XtreamCfg, streamId: string | number): string {
  return `${base(c)}/live/${encodeURIComponent(c.username.trim())}/${encodeURIComponent(c.password.trim())}/${streamId}.ts`;
}
export function buildMovieUrl(c: XtreamCfg, streamId: string | number, ext: string): string {
  return `${base(c)}/movie/${encodeURIComponent(c.username.trim())}/${encodeURIComponent(c.password.trim())}/${streamId}.${ext}`;
}
export function buildEpisodeUrl(c: XtreamCfg, streamId: string | number, ext: string): string {
  return `${base(c)}/series/${encodeURIComponent(c.username.trim())}/${encodeURIComponent(c.password.trim())}/${streamId}.${ext}`;
}

export interface XtreamItem { id: string; name: string; logo?: string; group?: string; ext?: string; year?: string; data?: unknown; }

export async function fetchXtreamCatalog(c: XtreamCfg, fetchImpl: typeof fetch = fetch): Promise<{
  live: Channel[]; movies: XtreamItem[]; series: XtreamItem[];
}> {
  const headers = {
    "User-Agent": "IPTVSmartersPro/1.0.0 (Windows NT 10.0; Win64; x64)",
    "Accept": "application/json, text/plain, */*",
  };

  const get = async (action: string, extra = "") => {
    try {
      const res = await fetchImpl(buildApiUrl(c, action, extra), { headers, cache: "no-store" });
      if (!res.ok) return [];
      const json = await res.json().catch(() => []);
      return Array.isArray(json) ? json : [];
    } catch {
      return [];
    }
  };

  const liveRaw = await get("get_live_streams");
  const vodRaw = await get("get_vod_streams");
  const seriesRaw = await get("get_series");

  let live: Channel[] = liveRaw.map((s, i) => ({
    id: `x::${s.stream_id}`,
    name: s.name || `Chaîne ${i + 1}`,
    logo: s.stream_icon || undefined,
    group: s.category_name || undefined,
    url: buildLiveUrl(c, s.stream_id),
  }));

  // Fallback M3U via get.php si player_api.php (get_live_streams) renvoie HTTP 513 ou un résultat vide
  if (live.length === 0) {
    try {
      const m3uUrl = buildProviderPlaylistUrl(c);
      const m3uRes = await fetchImpl(m3uUrl, { headers, cache: "no-store" });
      if (m3uRes.ok) {
        const text = await m3uRes.text();
        const { parseM3u } = await import("./m3u");
        live = parseM3u(text, 1);
      }
    } catch {
      // Ignorer
    }
  }

  const movies: XtreamItem[] = vodRaw.map((s) => ({
    id: String(s.stream_id), name: s.name || "Film",
    logo: s.stream_icon || undefined, group: s.category_name || undefined,
    ext: s.container_extension || "mp4", year: s.year || undefined,
  }));

  const series: XtreamItem[] = seriesRaw.map((s) => ({
    id: String(s.series_id), name: s.name || "Série",
    logo: s.cover || undefined, group: s.category_name || undefined, year: s.releaseDate || undefined,
  }));

  return { live, movies, series };
}

export async function fetchSeriesInfo(c: XtreamCfg, seriesId: string, fetchImpl: typeof fetch = fetch): Promise<{
  episodes: { id: string; num: number; title: string; ext: string; url: string }[];
}> {
  const res = await fetchImpl(buildApiUrl(c, "get_series_info", `&series_id=${encodeURIComponent(seriesId)}`), {
    headers: { "User-Agent": "IPTVSmartersPro/1.0.0 (Windows NT 10.0; Win64; x64)" },
    cache: "no-store",
  });
  if (!res.ok) return { episodes: [] };
  const json: any = await res.json().catch(() => ({}));
  const episodes: { id: string; num: number; title: string; ext: string; url: string }[] = [];
  for (const season of json.episodes ?? []) {
    for (const ep of season.episodes ?? []) {
      const ext = ep.container_extension || "mp4";
      episodes.push({
        id: String(ep.id), num: Number(ep.episode_num ?? episodes.length + 1),
        title: ep.title || `Épisode ${ep.episode_num ?? "?"}`, ext,
        url: buildEpisodeUrl(c, ep.id, ext),
      });
    }
  }
  return { episodes };
}
