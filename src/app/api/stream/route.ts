import { NextRequest, NextResponse } from "next/server";
import { signTarget, verifyTarget, type StreamAccess } from "@/lib/stream";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

function maskUrl(url: string): string {
  try {
    const p = new URL(url);
    return `${p.protocol}//${p.host}/[MASQUÉ_CREDENTIALS]`;
  } catch {
    return "[URL_MASQUÉE]";
  }
}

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
  const headers: Record<string, string> = {
    "User-Agent": "SNOT-TV/1.0",
    "Accept": "application/vnd.apple.mpegurl, application/x-mpegURL, video/*, */*;q=0.8",
    "Accept-Language": "fr-FR,fr;q=0.9,en;q=0.8",
    "Accept-Encoding": "identity",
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
  if (!verification) {
    return NextResponse.json({ error: "Lien de lecture invalide ou expiré" }, { status: 403 });
  }

  const target = verification.url;
  const access = verification.access;

  // Journalisation sécurisée sans exposer les identifiants amont en clair
  console.log(`[SnotStream] Requête proxy validée pour l'utilisateur #${access.userId} vers cible: ${maskUrl(target)}`);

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
