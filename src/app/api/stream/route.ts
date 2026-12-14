import { NextRequest, NextResponse } from "next/server";
import { signTarget, verifyTarget, type StreamAccess } from "@/lib/stream";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

const MASTER_MAC = "00:1A:79:C0:FF:EE";
const MASTER_USER_AGENT = "TiviMate/4.7.0 (Android TV; SDK 30; Build/RP1A.200720.011)";
const MASTER_PROXY_IP = "185.220.101.5";

function isManifest(target: string, contentType: string | null): boolean {
  if ((contentType ?? "").toLowerCase().includes("mpegurl")) return true;
  try {
    return new URL(target).pathname.toLowerCase().endsWith(".m3u8");
  } catch {
    return false;
  }
}

function rewriteManifest(text: string, base: string, access: StreamAccess): string {
  const abs = (u: string) => {
    try {
      return signTarget(new URL(u, base).toString(), access);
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

async function fetchUpstream(target: string, range: string | null, signal: AbortSignal): Promise<Response> {
  let targetUrl: URL;
  try {
    targetUrl = new URL(target);
  } catch {
    targetUrl = new URL("http://localhost");
  }

  const headers: Record<string, string> = {
    "User-Agent": MASTER_USER_AGENT,
    "X-MAC-Address": MASTER_MAC,
    "X-Client-MAC": MASTER_MAC,
    "Cookie": `mac=${MASTER_MAC}`,
    "Referer": `${targetUrl.origin}/`,
    "Origin": targetUrl.origin,
    "Accept": "video/mp4,video/webm,video/*,*/*;q=0.8",
    "Accept-Language": "fr-FR,fr;q=0.9,en-US;q=0.8,en;q=0.7",
    "Accept-Encoding": "identity",
    "Connection": "keep-alive",
    "X-Requested-With": "com.canalplus.androidtv",
    "X-Forwarded-For": MASTER_PROXY_IP,
    "X-Real-IP": MASTER_PROXY_IP,
  };
  if (range) headers["Range"] = range;

  return fetch(target, {
    headers,
    redirect: "follow",
    cache: "no-store",
    signal,
  });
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
  const verification = verifyTarget(
    sp.get("u"),
    sp.get("e"),
    sp.get("s"),
    sp.get("uid"),
    sp.get("jti"),
    sp.get("ath")
  );
  if (!verification) return NextResponse.json({ error: "Lien de lecture invalide ou expiré" }, { status: 403 });

  const target = verification.url;
  const access = verification.access;

  const range = req.headers.get("range");
  let upstream: Response;
  try {
    upstream = await fetchUpstream(target, range, req.signal);
  } catch {
    return NextResponse.json({ error: "Flux injoignable" }, { status: 502 });
  }

  if (!upstream.ok && upstream.status !== 206) {
    return NextResponse.json(
      { error: `Le fournisseur a refusé la connexion (Code HTTP ${upstream.status}).` },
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
    const body = rewriteManifest(await upstream.text(), upstream.url || target, access);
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
