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
      const ctrl = new AbortController();
      const t = setTimeout(() => ctrl.abort(), 15000);
      const res = await fetchImpl(buildApiUrl(c, action, extra), { headers, cache: "no-store", signal: ctrl.signal });
      clearTimeout(t);
      if (!res.ok) return [];
      const json = await res.json().catch(() => []);
      if (Array.isArray(json)) return json;
      if (typeof json === "object" && json !== null) return Object.values(json);
      return [];
    } catch {
      return [];
    }
  };

  // Exécution en parallèle pour une vitesse maximale
  const [liveRaw, vodRaw, seriesRaw] = await Promise.all([
    get("get_live_streams"),
    get("get_vod_streams"),
    get("get_series"),
  ]);

  let live: Channel[] = liveRaw
    .filter((s) => s && (s.stream_id || s.id || s.name))
    .map((s, i) => {
      const streamId = s.stream_id || s.id || i;
      return {
        id: `x::${streamId}`,
        name: s.name || `Chaîne ${i + 1}`,
        logo: s.stream_icon || s.icon || undefined,
        group: s.category_name || s.category_id || undefined,
        url: buildLiveUrl(c, streamId),
      };
    });

  // Fallback M3U via get.php si player_api.php renvoie vide ou échoue
  if (live.length === 0) {
    try {
      const m3uUrl = buildProviderPlaylistUrl(c);
      const ctrl = new AbortController();
      const t = setTimeout(() => ctrl.abort(), 15000);
      const m3uRes = await fetchImpl(m3uUrl, { headers, cache: "no-store", signal: ctrl.signal });
      clearTimeout(t);
      if (m3uRes.ok) {
        const text = await m3uRes.text();
        const { parseM3u } = await import("./m3u");
        live = parseM3u(text, 1);
      }
    } catch {
      // Ignorer
    }
  }

  const movies: XtreamItem[] = vodRaw
    .filter((s) => s && (s.stream_id || s.id))
    .map((s) => {
      const streamId = String(s.stream_id || s.id);
      return {
        id: streamId,
        name: s.name || "Film",
        logo: s.stream_icon || s.icon || undefined,
        group: s.category_name || undefined,
        ext: s.container_extension || "mp4",
        year: s.year || undefined,
      };
    });

  const series: XtreamItem[] = seriesRaw
    .filter((s) => s && (s.series_id || s.id))
    .map((s) => {
      const seriesId = String(s.series_id || s.id);
      return {
        id: seriesId,
        name: s.name || "Série",
        logo: s.cover || s.stream_icon || undefined,
        group: s.category_name || undefined,
        year: s.releaseDate || s.year || undefined,
      };
    });

  return { live, movies, series };
}

export async function fetchSeriesInfo(c: XtreamCfg, seriesId: string, fetchImpl: typeof fetch = fetch): Promise<{
  episodes: { id: string; num: number; title: string; ext: string; url: string }[];
}> {
  try {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 15000);
    const res = await fetchImpl(buildApiUrl(c, "get_series_info", `&series_id=${encodeURIComponent(seriesId)}`), {
      headers: { "User-Agent": "IPTVSmartersPro/1.0.0 (Windows NT 10.0; Win64; x64)" },
      cache: "no-store",
      signal: ctrl.signal,
    });
    clearTimeout(t);
    if (!res.ok) return { episodes: [] };
    const json: any = await res.json().catch(() => ({}));
    const episodes: { id: string; num: number; title: string; ext: string; url: string }[] = [];
    const episodeList = json.episodes ? (Array.isArray(json.episodes) ? json.episodes : Object.values(json.episodes)) : [];
    for (const season of episodeList) {
      const seasonEps = season && season.episodes ? (Array.isArray(season.episodes) ? season.episodes : Object.values(season.episodes)) : [];
      for (const ep of seasonEps as any[]) {
        if (!ep) continue;
        const ext = ep.container_extension || "mp4";
        episodes.push({
          id: String(ep.id || episodes.length + 1),
          num: Number(ep.episode_num ?? episodes.length + 1),
          title: ep.title || `Épisode ${ep.episode_num ?? "?"}`,
          ext,
          url: buildEpisodeUrl(c, ep.id, ext),
        });
      }
    }
    return { episodes };
  } catch {
    return { episodes: [] };
  }
}
