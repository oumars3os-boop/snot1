import { replacePlaylistChannels, replaceXtreamItems } from "@/lib/db";
import { parseM3u } from "@/lib/m3u";
import { fetchText } from "@/lib/fetchPlaylist";
import { fetchXtreamCatalog, type XtreamCfg } from "@/lib/xtream";

export async function syncPlaylist(p: {
  id: number;
  type: string;
  url: string | null;
  server: string | null;
  username: string | null;
  password: string | null;
  raw: string | null;
}) {
  if (p.type === "api") {
    const server = (p.server ?? "").trim();
    const username = (p.username ?? "").trim();
    const password = (p.password ?? "").trim();
    const cfg: XtreamCfg = { server, username, password };
    const cat = await fetchXtreamCatalog(cfg);
    await replacePlaylistChannels(p.id, cat.live.map((c) => ({ name: c.name, logo: c.logo, group: c.group, url: c.url })));
    await replaceXtreamItems(p.id, "movie", cat.movies);
    await replaceXtreamItems(p.id, "series", cat.series);
    return { channels: cat.live.length, movies: cat.movies.length, series: cat.series.length };
  }
  const raw = p.type === "url" ? await fetchText((p.url ?? "").trim()) : p.raw ?? "";
  const channels = parseM3u(raw, p.id);
  await replacePlaylistChannels(p.id, channels.map((c) => ({ name: c.name, logo: c.logo, group: c.group, url: c.url })));
  return { channels: channels.length, movies: 0, series: 0 };
}
