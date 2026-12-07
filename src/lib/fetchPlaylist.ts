export async function fetchText(url: string, timeoutMs = 45000): Promise<string> {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      signal: ctrl.signal,
      headers: { "User-Agent": "IPTVSmartersPro/1.0.0 (Windows NT 10.0; Win64; x64)", Accept: "*/*" },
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
