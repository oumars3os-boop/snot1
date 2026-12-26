import type { Channel } from "./channels";

export function parseM3u(text: string, playlistId: number): Channel[] {
  const lines = text.replace(/^\uFEFF/, "").split(/\r?\n/);
  const channels: Channel[] = [];
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!line.startsWith("#EXTINF")) continue;
    const info = line.slice("#EXTINF".length);
    // La virgule qui sépare le nom est la DERNIÈRE hors guillemets (un nom de groupe peut contenir une virgule)
    let comma = -1, inQ = false;
    for (let k = 0; k < info.length; k++) {
      if (info[k] === '"') inQ = !inQ;
      else if (info[k] === "," && !inQ) comma = k;
    }
    const attrs = comma >= 0 ? info.slice(0, comma) : info;
    const name = (comma >= 0 ? info.slice(comma + 1) : "").trim() || /tvg-name="([^"]*)"/.exec(attrs)?.[1]?.trim() || `Chaîne ${channels.length + 1}`;

    let url = "";
    let extGroup = "";
    for (let j = i + 1; j < lines.length; j++) {
      const next = lines[j].trim();
      if (next.startsWith("#EXTINF")) break; // pas d'URL pour cette entrée
      if (next.startsWith("#EXTGRP:")) extGroup = next.slice(8).trim();
      if (next && !next.startsWith("#")) { url = next; i = j; break; }
    }
    if (!/^https?:\/\//i.test(url)) continue;
    const logo = /tvg-logo="([^"]*)"/.exec(attrs)?.[1]?.trim() || undefined;
    const group = /group-title="([^"]*)"/.exec(attrs)?.[1]?.trim() || extGroup || undefined;
    channels.push({ id: `${playlistId}::${channels.length}`, name, logo, group, url });
  }
  return channels;
}
