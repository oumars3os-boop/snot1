import { NextRequest, NextResponse } from "next/server";
import { signTarget, verifyTarget, type StreamAccess } from "@/lib/stream";
import { convertStream } from "@/lib/convert";
import { getActiveAppTokenUser, getActiveSessionUser } from "@/lib/db";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

// Un lien signé ne doit plus fonctionner après révocation de la session ou fin d'abonnement.
// Cache court pour éviter une requête en base à chaque segment HLS.
const accessCache = new Map<string, number>();
const ACCESS_CACHE_MS = 15000;

async function isAccessActive(access: StreamAccess): Promise<boolean> {
  const key = `${access.userId}:${access.sessionJti ?? access.appTokenHash}`;
  const now = Date.now();
  if ((accessCache.get(key) ?? 0) > now) return true;

  let active = false;
  if (access.sessionJti) {
    const user = await getActiveSessionUser(access.sessionJti, access.userId);
    active = Boolean(user);
    if (user && user.role === "client" && user.expires_at) {
      const expiry = new Date(user.expires_at).getTime();
      active = Number.isFinite(expiry) && expiry > now;
    }
  } else if (access.appTokenHash) {
    const user = await getActiveAppTokenUser(access.appTokenHash);
    active = user?.id === access.userId;
  }

  if (active) {
    if (accessCache.size > 5000) accessCache.clear();
    accessCache.set(key, now + ACCESS_CACHE_MS);
  }
  return active;
}

function maskUrl(url: string): string {
  try {
    const p = new URL(url);
    return `${p.protocol}//${p.host}/[MASQUÉ_CREDENTIALS]`;
  } catch {
    return "[URL_MASQUÉE]";
  }
}

// Lecteurs VLC (f=ts) : le direct est demandé dans son format d'origine (.ts).
function liveTsVariant(target: string): string | null {
  try {
    const url = new URL(target);
    if (!/^(\/live)?\/[^/]+\/[^/]+\/\d+\.(m3u8|ts)$/i.test(url.pathname)) return null;
    url.pathname = url.pathname.replace(/\.m3u8$/i, ".ts");
    return url.toString();
  } catch {
    return null;
  }
}

function isManifest(target: string, contentType: string | null): boolean {
  const type = (contentType ?? "").toLowerCase();
  if (type.includes("mpegurl")) return true;
  // Une vidéo continue lue comme un texte ne finit jamais : chargement sans fin.
  if (type.startsWith("video/")) return false;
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
    "User-Agent": "VLC/3.0.20 LibVLC/3.0.20",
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
  if (!(await isAccessActive(access))) {
    return NextResponse.json({ error: "Session expirée ou révoquée" }, { status: 403 });
  }

  // Journalisation sécurisée sans exposer les identifiants amont en clair
  console.log(`[SnotStream] Requête proxy validée pour l'utilisateur #${access.userId} vers cible: ${maskUrl(target)}`);

  // c=1 : la lecture directe a échoué, on convertit (direct uniquement).
  if (sp.get("c") === "1" && !/\/(movie|series)\//i.test(target)) {
    const converted = await convertStream(liveTsVariant(target) ?? target, req.signal);
    console.log(`[SnotStream] Conversion : code ${converted.status} pour ${maskUrl(target)}`);
    return converted;
  }

  const range = req.headers.get("range");
  let upstream: Response;
  try {
    const ts = sp.get("f") === "ts" ? liveTsVariant(target) : null;
    upstream = await fetchUpstream(ts ?? target, range, req.signal);
    // Pas de version .ts chez ce fournisseur : on reprend l'adresse .m3u8.
    if (ts && !upstream.ok) {
      await upstream.body?.cancel();
      upstream = await fetchUpstream(target, range, req.signal);
    }
    // Film absent sous son extension d'origine : certains fournisseurs ne servent que le .mp4.
    if (upstream.status === 404 && /\/(movie|series)\/.+\.(mkv|avi|wmv|flv)$/i.test(target)) {
      await upstream.body?.cancel();
      upstream = await fetchUpstream(target.replace(/\.[a-z0-9]+$/i, ".mp4"), range, req.signal);
    }
  } catch (error: any) {
    console.log(`[SnotStream] Flux injoignable (${error?.cause?.code ?? error?.name}) : ${maskUrl(target)}`);
    return NextResponse.json({ error: "Flux injoignable" }, { status: 502 });
  }

  if (!upstream.ok && upstream.status !== 206) {
    console.log(`[SnotStream] Refus du fournisseur : code ${upstream.status} pour ${maskUrl(target)}`);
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

  const isSegment = /\.(ts|m4s|mp4|aac)(\?.*)?$/i.test(target) || (ctype && ctype.toLowerCase().startsWith("video/"));
  const headers = new Headers({
    "Cache-Control": isSegment ? "private, max-age=3600, no-transform" : "private, no-store, no-transform",
    "Accept-Ranges": "bytes",
    ...corsHeaders,
  });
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
