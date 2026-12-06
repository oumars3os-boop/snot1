import type { Channel } from "./channels";

export function parseM3u(text: string, playlistId: number): Channel[] {
  const lines = text.split(/\r?\n/);
  const channels: Channel[] = [];
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!line.startsWith("#EXTINF")) continue;
    const info = line.slice("#EXTINF".length);
    const comma = info.indexOf(",");
    const attrs = comma >= 0 ? info.slice(0, comma) : info;
    const name = (comma >= 0 ? info.slice(comma + 1) : "").trim() || `Chaîne ${channels.length + 1}`;

    let url = "";
    let j = i + 1;
    while (j < lines.length) {
      const nextLine = lines[j].trim();
      if (nextLine && !nextLine.startsWith("#")) {
        url = nextLine;
        i = j;
        break;
      }
      j++;
    }

    if (!url) continue;
    const logo = /tvg-logo="([^"]*)"/.exec(attrs)?.[1] || undefined;
    const group = /group-title="([^"]*)"/.exec(attrs)?.[1] || undefined;
    channels.push({ id: `${playlistId}::${channels.length}`, name, logo, group, url });
  }
  return channels;
}
