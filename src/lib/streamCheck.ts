import { providerFetch } from "@/lib/providerFetch";
import { IPTV_USER_AGENT } from "./userAgent";
// Teste un flux : 2 = fluide, 1 = saccadé, 0 = ne répond pas.
const HEADERS = { "User-Agent": IPTV_USER_AGENT, "Accept-Encoding": "identity" };

async function read(res: Response, maxMs: number) {
  const reader = res.body!.getReader();
  const start = Date.now();
  let bytes = 0, last = start, gap = 0;
  let timedOut = false;
  const timer = setTimeout(() => { timedOut = true; void reader.cancel().catch(() => {}); }, maxMs);
  try {
    for (;;) {
      const { done, value } = await reader.read();
      gap = Math.max(gap, Date.now() - last);
      last = Date.now();
      if (done) break;
      bytes += value.length;
      if (bytes > 8_000_000) break;
    }
  } finally {
    clearTimeout(timer);
    void reader.cancel().catch(() => {});
  }
  return { bytes, gap, timedOut, ms: Math.max(1, Date.now() - start) };
}

export async function checkStream(url: string, depth = 0): Promise<0 | 1 | 2> {
  try {
    const res = await providerFetch(url, { headers: HEADERS, cache: "no-store", redirect: "follow", signal: AbortSignal.timeout(12000) });
    const type = (res.headers.get("content-type") ?? "").toLowerCase();
    if (!res.ok || !res.body || type.includes("text/html") || type.includes("json")) {
      void res.body?.cancel().catch(() => {});
      return 0;
    }
    if (type.includes("mpegurl") || /\.m3u8(\?|$)/i.test(res.url || url)) {
      const lines = (await res.text()).split(/\r?\n/).map((l) => l.trim());
      const media = lines.filter((l) => l && !l.startsWith("#"));
      if (!lines[0]?.startsWith("#EXTM3U") || !media.length || depth > 2) return 0;
      const master = lines.some((l) => l.startsWith("#EXT-X-STREAM-INF"));
      const next = new URL(media[master ? 0 : media.length - 1], res.url || url).toString();
      if (master) return checkStream(next, depth + 1);
      const seconds = Number(/#EXTINF:([\d.]+)/.exec(lines.join("\n"))?.[1] ?? 6);
      const segment = await providerFetch(next, { headers: HEADERS, cache: "no-store", signal: AbortSignal.timeout(12000) });
      if (!segment.ok || !segment.body) return 0;
      const s = await read(segment, 10000);
      if (s.bytes < 10_000) return 0;
      return !s.timedOut && s.ms < seconds * 800 ? 2 : 1;
    }
    // Flux continu (.ts) : on écoute 6 secondes et on cherche les coupures.
    const s = await read(res, 6000);
    if (s.bytes < 50_000) return 0;
    const kbps = (s.bytes * 8) / s.ms;
    return s.gap < 2500 && kbps > 500 ? 2 : 1;
  } catch {
    return 0;
  }
}
