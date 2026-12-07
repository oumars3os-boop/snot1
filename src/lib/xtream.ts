import type { Channel } from "./channels";

export interface XtreamCfg { server: string; username: string; password: string; }

const UA = "IPTVSmartersPro/1.0.0 (Windows NT 10.0; Win64; x64)";

function base(c: XtreamCfg): string {
  let s = (c.server ?? "").trim();
  if (!s) return "";
  if (!/^https?:\/\//i.test(s)) s = `http://${s}`;
  return s.replace(/\/+$/, "");
}
const u = (c: XtreamCfg) => encodeURIComponent(c.username.trim());
const p = (c: XtreamCfg) => encodeURIComponent(c.password.trim());

export function buildProviderPlaylistUrl(c: XtreamCfg): string {
  return `${base(c)}/get.php?username=${u(c)}&password=${p(c)}&type=m3u_plus&output=ts`;
}
export function buildApiUrl(c: XtreamCfg, action = "", extra = ""): string {
  return `${base(c)}/player_api.php?username=${u(c)}&password=${p(c)}${action ? `&action=${action}` : ""}${extra}`;
}
export function buildLiveUrl(c: XtreamCfg, streamId: string | number): string {
  return `${base(c)}/live/${u(c)}/${p(c)}/${streamId}.ts`;
}
export function buildMovieUrl(c: XtreamCfg, streamId: string | number, ext: string): string {
  return `${base(c)}/movie/${u(c)}/${p(c)}/${streamId}.${ext}`;
}
export function buildEpisodeUrl(c: XtreamCfg, streamId: string | number, ext: string): string {
  return `${base(c)}/series/${u(c)}/${p(c)}/${streamId}.${ext}`;
}

export interface XtreamItem { id: string; name: string; logo?: string; group?: string; ext?: string; year?: string; data?: unknown; }

async function getJson(url: string, timeoutMs: number, fetchImpl: typeof fetch, revalidate?: number): Promise<any> {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetchImpl(url, {
      headers: { "User-Agent": UA, Accept: "application/json, text/plain, */*" },
      signal: ctrl.signal,
      ...(revalidate ? ({ next: { revalidate } } as any) : { cache: "no-store" as const }),
    });
    if (!res.ok) throw new Error(`le serveur a répondu HTTP ${res.status}`);
    const text = await res.text();
    try {
      return JSON.parse(text);
    } catch {
      throw new Error("réponse invalide du serveur (vérifiez l'adresse et le port, ce n'est pas une API Xtream)");
    }
  } catch (e: any) {
    if (e?.name === "AbortError") throw new Error("le serveur n'a pas répondu à temps");
    throw new Error(e?.cause?.code ? `${e.message} (${e.cause.code})` : e?.message ?? "erreur réseau");
  } finally {
    clearTimeout(t);
  }
}

const toList = (json: any): any[] => {
  if (Array.isArray(json)) return json;
  if (json && typeof json === "object") return Object.values(json);
  return [];
};
const clean = (s: unknown): string => (typeof s === "string" ? s.replace(/\s+/g, " ").trim() : "");
const yearOf = (...vals: unknown[]): string | undefined => {
  for (const v of vals) {
    const m = /(19|20)\d{2}/.exec(String(v ?? ""));
    if (m) return m[0];
  }
  return undefined;
};

export async function fetchXtreamCatalog(c: XtreamCfg, fetchImpl: typeof fetch = fetch): Promise<{
  live: Channel[]; movies: XtreamItem[]; series: XtreamItem[]; warnings: string[];
}> {
  const warnings: string[] = [];

  // 1) Vérifie les identifiants AVANT de télécharger le catalogue : message d'erreur clair
  const auth = await getJson(buildApiUrl(c), 20000, fetchImpl).catch((e) => {
    throw new Error(`Serveur Xtream inaccessible : ${e.message}`);
  });
  if (auth?.user_info) {
    if (Number(auth.user_info.auth) === 0) throw new Error("Identifiant ou mot de passe refusé par le serveur Xtream.");
    const status = String(auth.user_info.status ?? "Active");
    if (status && status.toLowerCase() !== "active") throw new Error(`Abonnement IPTV non actif (statut : ${status}).`);
  }

  // 2) Catégories + flux en parallèle (une liste en échec ne bloque pas les autres)
  const T = 55000;
  const grab = (action: string) => getJson(buildApiUrl(c, action), T, fetchImpl).then(toList);
  const [catL, catV, catS, liveR, vodR, serR] = await Promise.allSettled([
    grab("get_live_categories"), grab("get_vod_categories"), grab("get_series_categories"),
    grab("get_live_streams"), grab("get_vod_streams"), grab("get_series"),
  ]);
  const val = (r: PromiseSettledResult<any[]>, label: string): any[] => {
    if (r.status === "fulfilled") return r.value;
    warnings.push(`${label} : ${r.reason?.message ?? "échec"}`);
    return [];
  };
  const catMap = (r: PromiseSettledResult<any[]>) => {
    const m = new Map<string, string>();
    if (r.status === "fulfilled") for (const x of r.value) if (x?.category_id != null) m.set(String(x.category_id), clean(x.category_name));
    return m;
  };
  const mL = catMap(catL), mV = catMap(catV), mS = catMap(catS);

  const liveRaw = val(liveR, "Chaînes");
  const vodRaw = val(vodR, "Films");
  const seriesRaw = val(serR, "Séries");

  let live: Channel[] = liveRaw
    .filter((s) => s && (s.stream_id || s.id))
    .map((s, i) => {
      const streamId = s.stream_id || s.id;
      return {
        id: `x::${streamId}`,
        name: clean(s.name) || `Chaîne ${i + 1}`,
        logo: clean(s.stream_icon || s.icon) || undefined,
        group: clean(s.category_name) || mL.get(String(s.category_id)) || undefined,
        url: buildLiveUrl(c, streamId),
      };
    });

  // Repli M3U (get.php) si l'API ne renvoie aucune chaîne
  if (live.length === 0) {
    try {
      const ctrl = new AbortController();
      const t = setTimeout(() => ctrl.abort(), 45000);
      const res = await fetchImpl(buildProviderPlaylistUrl(c), { headers: { "User-Agent": UA }, cache: "no-store", signal: ctrl.signal });
      clearTimeout(t);
      if (res.ok) {
        const { parseM3u } = await import("./m3u");
        live = parseM3u(await res.text(), 1);
      }
    } catch {
      /* repli facultatif */
    }
  }

  const movies: XtreamItem[] = vodRaw
    .filter((s) => s && (s.stream_id || s.id))
    .map((s) => ({
      id: String(s.stream_id || s.id),
      name: clean(s.name) || "Film",
      logo: clean(s.stream_icon || s.cover || s.icon) || undefined,
      group: clean(s.category_name) || mV.get(String(s.category_id)) || undefined,
      ext: clean(s.container_extension) || "mp4",
      year: yearOf(s.year, s.releaseDate, s.release_date, s.name),
    }));

  const series: XtreamItem[] = seriesRaw
    .filter((s) => s && (s.series_id || s.id))
    .map((s) => ({
      id: String(s.series_id || s.id),
      name: clean(s.name) || "Série",
      logo: clean(s.cover || s.stream_icon) || undefined,
      group: clean(s.category_name) || mS.get(String(s.category_id)) || undefined,
      year: yearOf(s.year, s.releaseDate, s.release_date, s.name),
    }));

  if (live.length + movies.length + series.length === 0) {
    throw new Error(`Aucun contenu reçu du serveur.${warnings.length ? " " + warnings.join(" · ") : " Vérifiez que l'abonnement contient des chaînes/films/séries."}`);
  }
  return { live, movies, series, warnings };
}

export interface Episode { id: string; season: number; num: number; title: string; ext: string; url: string; }
export interface SeriesDetail {
  name?: string; cover?: string; plot?: string; year?: string; genre?: string; rating?: string;
  seasons: { season: number; episodes: Episode[] }[];
}

// Format réel de get_series_info : { info, episodes: { "1": [ {id, episode_num, title, container_extension, season…}, … ], "2": [...] } }
// (l'ancien code cherchait season.episodes et ne trouvait donc JAMAIS d'épisodes)
export async function fetchSeriesInfo(c: XtreamCfg, seriesId: string, fetchImpl: typeof fetch = fetch): Promise<SeriesDetail> {
  const json = await getJson(buildApiUrl(c, "get_series_info", `&series_id=${encodeURIComponent(seriesId)}`), 25000, fetchImpl, 900);
  const info = json?.info ?? {};
  const raw = json?.episodes;
  const groups: { key: string; list: any[] }[] = [];
  if (Array.isArray(raw)) {
    // soit tableau de saisons (chacune = tableau d'épisodes), soit tableau plat d'épisodes
    raw.forEach((entry, i) => {
      if (Array.isArray(entry)) groups.push({ key: String(i + 1), list: entry });
      else if (entry && Array.isArray(entry.episodes)) groups.push({ key: String(entry.season ?? i + 1), list: entry.episodes });
      else if (entry) groups.push({ key: String(entry.season ?? 1), list: [entry] });
    });
  } else if (raw && typeof raw === "object") {
    for (const [key, v] of Object.entries(raw)) groups.push({ key, list: Array.isArray(v) ? v : toList(v) });
  }

  const bySeason = new Map<number, Episode[]>();
  for (const g of groups) {
    for (const ep of g.list) {
      if (!ep || ep.id == null) continue;
      const season = Number(ep.season ?? g.key) || 1;
      const ext = clean(ep.container_extension) || "mp4";
      const num = Number(ep.episode_num) || (bySeason.get(season)?.length ?? 0) + 1;
      const arr = bySeason.get(season) ?? [];
      arr.push({
        id: String(ep.id), season, num,
        title: clean(ep.title) || `Épisode ${num}`,
        ext, url: buildEpisodeUrl(c, ep.id, ext),
      });
      bySeason.set(season, arr);
    }
  }
  const seasons = [...bySeason.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([season, episodes]) => ({ season, episodes: episodes.sort((a, b) => a.num - b.num) }));
  return {
    name: clean(info.name) || undefined,
    cover: clean(info.cover) || undefined,
    plot: clean(info.plot) || undefined,
    year: yearOf(info.releaseDate, info.release_date, info.year),
    genre: clean(info.genre) || undefined,
    rating: clean(info.rating) || undefined,
    seasons,
  };
}
