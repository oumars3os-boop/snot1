export interface Channel {
  id: string;        // "<playlistId>::<index>"
  name: string;
  logo?: string;
  group?: string;
  url: string;       // URL du flux principal (meilleure qualité)
  fallbackUrls?: string[]; // Versions alternatives (HD, SD) pour basculement automatique
}

// Harmonisation et normalisation avancée des noms de chaînes (ex: "RT1 (SD)", "RTI 1 HD", "RTI 1 4K" -> "RTI 1")
export function normalizeChannelName(name: string): string {
  return (name || "")
    .replace(/\b(UHD|4K|FHD|HD|SD|HEVC|FRENCH|FR|FHD\+|HD\+|720p|1080p|2160p|3D|HEVC|H264|RAW|VIP|PREMIUM)\b/gi, "")
    .replace(/\bRT(\d+)\b/gi, "RTI $1")
    .replace(/[\[\]()]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .toUpperCase();
}

// Détection intelligente des doublons et sélection exclusive de la meilleure qualité (UHD/4K > FHD > HD > SD)
export function deduplicateAndPrioritizeChannels(channels: Channel[]): Channel[] {
  const map = new Map<string, { channel: Channel; score: number; allUrls: string[] }>();

  const getScore = (c: Channel) => {
    const text = `${c.name} ${c.group ?? ""}`.toUpperCase();
    if (text.includes("UHD") || text.includes("4K") || text.includes("2160P")) return 4;
    if (text.includes("FHD") || text.includes("1080P") || text.includes("FHD+")) return 3;
    if (text.includes("HD") || text.includes("720P") || text.includes("HD+")) return 2;
    return 1;
  };

  for (const c of channels) {
    const norm = normalizeChannelName(c.name);
    if (!norm) continue;
    const score = getScore(c);
    const existing = map.get(norm);
    if (!existing) {
      map.set(norm, { channel: { ...c }, score, allUrls: [c.url] });
    } else {
      existing.allUrls.push(c.url);
      if (score > existing.score) {
        map.set(norm, {
          channel: { ...c, fallbackUrls: existing.allUrls },
          score,
          allUrls: existing.allUrls,
        });
      } else {
        existing.channel.fallbackUrls = existing.allUrls;
      }
    }
  }

  return Array.from(map.values()).map((item) => item.channel);
}

// Trie et affiche en priorité les chaînes en français au début
export function sortChannels(channels: Channel[]): Channel[] {
  const isFrench = (c: Channel) => {
    const text = `${c.name} ${c.group ?? ""}`.toUpperCase();
    return (
      text.includes("FR") ||
      text.includes("FRANCE") ||
      text.includes("FRENCH") ||
      text.includes("CANAL") ||
      text.includes("BEIN") ||
      text.includes("RMC") ||
      text.includes("TF1") ||
      text.includes("M6") ||
      text.includes("BFM") ||
      text.includes("CNEWS") ||
      text.includes("RFI") ||
      text.includes("SPORT") ||
      text.includes("CINEMA") ||
      text.includes("CINE") ||
      text.includes("AFRICA") ||
      text.includes("DOCUMENTAIRE") ||
      text.includes("INFO") ||
      text.includes("GENERALISTE")
    );
  };

  return [...channels].sort((a, b) => {
    const aFr = isFrench(a);
    const bFr = isFrench(b);
    if (aFr && !bFr) return -1;
    if (!aFr && bFr) return 1;
    return a.name.localeCompare(b.name);
  });
}

export function filterAllowedChannels(all: Channel[], allowed: Set<string>): Channel[] {
  return all.filter((c) => allowed.has(c.url) || (c.fallbackUrls && c.fallbackUrls.some((u) => allowed.has(u))));
}
