import { NextRequest, NextResponse } from "next/server";
import { signTarget, verifyTarget } from "@/lib/stream";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

// Liste de fausses identités (Caméléon) pour tromper le fournisseur IPTV
const USER_AGENTS = [
  "CanalPlusSport/5.12.0 (Android TV; SDK 30; Build/RP1A.200720.011)",
  "CanalPlus/6.11.0 (Android 11; SmartTV; Build/RQ3A.210805.001)",
  "IPTVSmartersPro/3.1.5 (Android 11; SmartTV; Build/RQ3A.210805.001)",
  "TiviMate/4.7.0 (Android TV; SDK 30; Build/RP1A.200720.011)",
  "VLC/3.0.18 LibVLC/3.0.18",
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36",
];

function isManifest(target: string, contentType: string | null): boolean {
  if ((contentType ?? "").toLowerCase().includes("mpegurl")) return true;
  try {
    return new URL(target).pathname.toLowerCase().endsWith(".m3u8");
  } catch {
    return false;
  }
}

function rewriteManifest(text: string, base: string): string {
  const abs = (u: string) => {
    try {
      return signTarget(new URL(u, base).toString());
    } catch {
      return u;
    }
  };
  return text
    .split(/\r?\n/)
    .map((line) => {
      const t = line.trim();
      if (!t) return line;
      if (t.startsWith("#")) return line.replace(/URI="([^"]+)"/g, (_m, u) => `URI="${abs(u)}"`);
      return abs(t);
    })
    .join("\n");
}

async function fetchUpstreamWithRetry(target: string, range: string | null, signal: AbortSignal): Promise<Response> {
  let targetUrl: URL;
  try {
    targetUrl = new URL(target);
  } catch {
    targetUrl = new URL("http://localhost");
  }

  let lastRes: Response | null = null;

  for (let i = 0; i < USER_AGENTS.length; i++) {
    // 🎭 TECHNIQUE CAMÉLÉON : Rotation aléatoire de l'User-Agent et fausse IP client (X-Forwarded-For)
    const randomUA = USER_AGENTS[Math.floor(Math.random() * USER_AGENTS.length)];
    const fakeIp = `192.168.${Math.floor(Math.random() * 250) + 1}.${Math.floor(Math.random() * 250) + 1}`;

    const headers: Record<string, string> = {
      "User-Agent": randomUA,
      "Referer": `${targetUrl.origin}/`,
      "Origin": targetUrl.origin,
      "Accept": "video/mp4,video/webm,video/*,*/*;q=0.8",
      "Accept-Language": "fr-FR,fr;q=0.9,en-US;q=0.8,en;q=0.7",
      "Accept-Encoding": "identity",
      "Connection": "keep-alive",
      "X-Requested-With": "com.canalplus.androidtv",
      "X-Forwarded-For": fakeIp,
    };
    if (range) headers["Range"] = range;

    try {
      const res = await fetch(target, {
        headers,
        redirect: "follow",
        cache: "no-store",
        signal,
      });
      if (res.ok || res.status === 206) return res;
      lastRes = res;
      if (![401, 403, 500, 502, 503].includes(res.status)) {
        return res;
      }
    } catch (e) {
      if (i === USER_AGENTS.length - 1) throw e;
    }
  }

  return lastRes ?? new Response("Flux refusé par le fournisseur", { status: 502 });
}

export async function OPTIONS() {
  return new NextResponse(null, {
    status: 204,
    headers: {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "GET, OPTIONS",
      "Access-Control-Allow-Headers": "Range, Content-Type",
    },
  });
}

export async function GET(req: NextRequest) {
  const sp = req.nextUrl.searchParams;
  const target = verifyTarget(sp.get("u"), sp.get("e"), sp.get("s"));
  if (!target) return NextResponse.json({ error: "Lien de lecture invalide ou expiré" }, { status: 403 });

  const range = req.headers.get("range");
  let upstream: Response;
  try {
    upstream = await fetchUpstreamWithRetry(target, range, req.signal);
  } catch {
    return NextResponse.json({ error: "Flux injoignable (impossible de contacter le serveur fournisseur)" }, { status: 502 });
  }

  if (!upstream.ok && upstream.status !== 206) {
    return NextResponse.json(
      { error: `Le fournisseur de playlist a refusé la connexion (Code HTTP ${upstream.status}).` },
      { status: upstream.status }
    );
  }

  const corsHeaders = {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "GET, OPTIONS",
    "Access-Control-Allow-Headers": "Range, Content-Type",
    "X-Powered-By": "",
  };

  const ctype = upstream.headers.get("content-type");
  if (isManifest(upstream.url || target, ctype)) {
    const body = rewriteManifest(await upstream.text(), upstream.url || target);
    return new Response(body, {
      status: 200,
      headers: { "Content-Type": "application/vnd.apple.mpegurl", "Cache-Control": "private, max-age=2, no-store", ...corsHeaders },
    });
  }

  const headers = new Headers({ "Cache-Control": "private, max-age=10", ...corsHeaders });
  for (const h of ["content-type", "content-range", "accept-ranges"]) {
    const v = upstream.headers.get(h);
    if (v) headers.set(h, v);
  }
  if (!upstream.headers.get("content-encoding")) {
    const len = upstream.headers.get("content-length");
    if (len) headers.set("content-length", len);
  }
  return new Response(upstream.body, { status: upstream.status, headers });
}
