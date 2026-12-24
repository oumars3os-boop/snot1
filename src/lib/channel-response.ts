export interface NormalizedChannel {
  id: string;
  name: string;
  logo: string | null;
  group: string | null;
  url: string;
  allowed: boolean;
  address: string | null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function channelRows(payload: unknown): unknown[] {
  if (Array.isArray(payload)) return payload;
  if (!isRecord(payload)) throw new Error("Format de réponse du catalogue invalide.");

  for (const key of ["channels", "items", "results"]) {
    if (Array.isArray(payload[key])) return payload[key] as unknown[];
  }
  if (payload.data !== undefined) return channelRows(payload.data);
  throw new Error("La réponse du catalogue ne contient aucune liste de chaînes.");
}

function firstString(row: Record<string, unknown>, keys: string[]): string {
  for (const key of keys) {
    const value = row[key];
    if (typeof value === "string" || typeof value === "number") {
      const text = String(value).trim();
      if (text) return text;
    }
  }
  return "";
}

export function normalizeChannelList(payload: unknown): NormalizedChannel[] {
  return channelRows(payload).flatMap((value, index) => {
    if (!isRecord(value)) return [];

    const url = firstString(value, ["url", "streamUrl", "stream_url", "channel_url"]);
    if (!url) return [];

    return [{
      id: firstString(value, ["id", "channelId", "channel_id"]) || url,
      name: firstString(value, ["name", "title", "tvg_name"]) || `Chaîne ${index + 1}`,
      logo: firstString(value, ["logo", "tvg_logo", "stream_icon"]) || null,
      group: firstString(value, ["group", "groupTitle", "group_title", "category_name"]) || null,
      url,
      allowed: value.allowed === true,
      address: firstString(value, ["address"]) || null,
    }];
  });
}
