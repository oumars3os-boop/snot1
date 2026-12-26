import { providerFetch } from "@/lib/providerFetch";
import { IPTV_USER_AGENT } from "./userAgent";
export async function fetchText(url: string, timeoutMs = 45000): Promise<string> {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await providerFetch(url, {
      signal: ctrl.signal,
      headers: { "User-Agent": IPTV_USER_AGENT, Accept: "*/*" },
      cache: "no-store",
    });
    if (!res.ok) throw new Error(`le serveur a répondu HTTP ${res.status}`);
    return await res.text();
  } catch (e: any) {
    if (e?.name === "AbortError") throw new Error("le serveur n'a pas répondu à temps");
    throw e;
  } finally {
    clearTimeout(t);
  }
}
