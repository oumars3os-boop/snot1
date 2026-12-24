export interface Channel {
  id: string;        // "<playlistId>::<index>"
  name: string;
  logo?: string;
  group?: string;
  address?: string | null; // serveur de la playlist (VPS / Railway)
  url: string;       // URL du flux principal (meilleure qualité)
  fallbackUrls?: string[]; // Toutes les adresses de la même chaîne
  ids?: string[];          // Tous les identifiants de la même chaîne
  groups?: string[];       // Toutes les catégories de la même chaîne
  names?: string[];        // Tous les noms de la même chaîne (recherche)
}

// Clé commune à toutes les versions d'une chaîne : "FR: TF1 FHD", "|FR| TF 1 ᴴᴰ" et "TF1 (SD)" -> "TF1".
// Les préfixes des autres pays (AR:, UK:...) sont gardés : ce n'est pas la même diffusion.
export function channelKey(name: string): string {
  const key = (name || "")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toUpperCase()
    .replace(/^[^\p{L}\p{N}]*(FRANCE|FRA|FR)\s*[:|\]\-]+/u, "")
    .replace(/\b(UHD|4K|FHD|HD|SD|HEVC|H ?26[45]|720P|1080P|2160P|RAW|VIP|BACKUP)\b\+?/g, " ")
    .replace(/\bRT(\d+)\b/g, "RTI $1")
    .replace(/[^\p{L}\p{N}+]+/gu, "");
  return key || (name || "").trim().toUpperCase();
}

/** Résultat du test d'un flux : 2 = fluide, 1 = saccadé, 0 = ne répond pas. */
export type Health = Map<string, number>;

// À état égal : FHD puis HD, puis SD, et la 4K en dernier (elle bloque plus souvent).
function quality(c: Channel): number {
  const text = `${c.name} ${c.group ?? ""}`.normalize("NFKD").toUpperCase();
  if (/\b(UHD|4K|2160P)\b/.test(text)) return 1;
  if (/\b(FHD|1080P)\b/.test(text)) return 4;
  if (/\b(HD|720P)\b/.test(text)) return 3;
  return 2;
}

const isSeparator = (name: string) => /^\s*([#=*\-_])\1{2,}/.test(name || "");

/** Une seule entrée par chaîne : la version qui joue le mieux. Les autres ne sont pas affichées. */
export function deduplicateAndPrioritizeChannels(channels: Channel[], health: Health = new Map()): Channel[] {
  const map = new Map<string, Channel[]>();
  for (const c of channels) {
    if (isSeparator(c.name)) continue; // lignes de décoration "##### SPORT #####"
    const key = channelKey(c.name);
    const list = map.get(key);
    if (list) list.push(c);
    else map.set(key, [c]);
  }
  const state = (c: Channel) => health.get(c.url) ?? 1.5; // non testé : entre saccadé et fluide
  return [...map.values()].map((versions) => {
    const best = versions.reduce((a, b) => (state(b) - state(a) || quality(b) - quality(a)) > 0 ? b : a);
    return {
      ...best,
      fallbackUrls: [...new Set(versions.map((v) => v.url))],
      ids: versions.map((v) => v.id),
      groups: [...new Set(versions.flatMap((v) => (v.group ? [v.group] : [])))],
      names: versions.map((v) => v.name),
    };
  });
}

// Chaînes françaises en premier (mots entiers : "AFRICA" ne compte plus comme "FR").
export function sortChannels(channels: Channel[]): Channel[] {
  const french = /\b(FR|FRA|FRANCE|FRENCH|FRANCAIS|FRANCAISE|TF1|M6|BFM|CNEWS|RFI|CANAL|RMC)\b/;
  const isFrench = (c: Channel) => french.test(`${c.name} ${c.group ?? ""}`.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase());
  return channels
    .map((c) => ({ c, f: isFrench(c) ? 0 : 1 }))
    .sort((a, b) => a.f - b.f || a.c.name.localeCompare(b.c.name))
    .map((x) => x.c);
}

export function filterAllowedChannels(all: Channel[], allowed: Set<string>): Channel[] {
  return all.filter((c) => allowed.has(c.url) || (c.fallbackUrls && c.fallbackUrls.some((u) => allowed.has(u))));
}
