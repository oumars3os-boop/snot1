import { providerFetch } from "@/lib/providerFetch";
import { IPTV_USER_AGENT } from "@/lib/userAgent";
import { NextRequest, NextResponse } from "next/server";
import { signTarget, verifyTarget, type StreamAccess } from "@/lib/stream";
import { convertStream } from "@/lib/convert";
import { bufferedStream } from "@/lib/buffered";
import { explainStatus, recordFailure } from "@/lib/diagnose";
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
    "User-Agent": IPTV_USER_AGENT,
    "Accept": "application/vnd.apple.mpegurl, application/x-mpegURL, video/*, */*;q=0.8",
    "Accept-Language": "fr-FR,fr;q=0.9,en;q=0.8",
    "Accept-Encoding": "identity",
  };
  if (range) headers["Range"] = range;

  return providerFetch(target, {
    headers,
    redirect: "follow",
    cache: "no-store",
    signal,
  });
}

// Code 458 : le fournisseur considère que toutes les connexions de l'abonnement sont prises.
// Cause fréquente : la lecture précédente du même utilisateur n'est pas encore fermée.
const openMovies = new Map<number, AbortController>();
const movieSignals = new WeakMap<Response, AbortSignal>();

async function fetchMovie(target: string, range: string | null, signal: AbortSignal, userId: number): Promise<Response> {
  const own = new AbortController();
  const both = AbortSignal.any([signal, own.signal]);
  let upstream = await fetchUpstream(target, range, both);
  for (let attempt = 0; upstream.status === 458 && attempt < 2 && !signal.aborted; attempt++) {
    await upstream.body?.cancel();
    openMovies.get(userId)?.abort(); // on libère notre ancienne connexion
    openMovies.delete(userId);
    await new Promise((resolve) => setTimeout(resolve, 2000));
    upstream = await fetchUpstream(target, range, both);
  }
  if (upstream.ok) openMovies.set(userId, own);
  movieSignals.set(upstream, both);
  return upstream;
}

// Ajoute la réserve et la reconnexion autour de la réponse du fournisseur.
function withReserve(upstream: Response, url: string, live: boolean, signal: AbortSignal): ReadableStream<Uint8Array> | null {
  if (!upstream.body) return null;
  const size = upstream.headers.get("content-encoding") ? null : upstream.headers.get("content-length");
  // Morceau demandé par le lecteur : la reprise doit rester à la même position dans le fichier.
  const part = /bytes (\d+)-(\d+)/.exec(upstream.headers.get("content-range") ?? "");
  const start = part ? Number(part[1]) : 0;
  return bufferedStream(upstream.body, {
    length: size ? Number(size) : null,
    live,
    signal,
    reopen: async (received) => {
      const from = start + received;
      const range = live ? null : `bytes=${from}-${part ? part[2] : ""}`;
      const next = await fetchUpstream(url, range, signal);
      const valid = live
        ? next.ok
        : (next.status === 206 && (next.headers.get("content-range") ?? "").startsWith(`bytes ${from}-`)) ||
          (from === 0 && next.status === 200);
      if (valid) return next;
      await next.body?.cancel();
      return null;
    },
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
    upstream = /\/(movie|series)\//i.test(target)
      ? await fetchMovie(target, range, req.signal, access.userId)
      : await fetchUpstream(ts ?? target, range, req.signal);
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
    recordFailure(access.userId, target, `Fournisseur injoignable (${error?.cause?.code ?? error?.name ?? "erreur"})`);
    return NextResponse.json({ error: "Flux injoignable" }, { status: 502 });
  }

  if (!upstream.ok && upstream.status !== 206) {
    recordFailure(access.userId, target, explainStatus(upstream.status)[0]);
    console.log(`[SnotStream] Refus du fournisseur : code ${upstream.status} pour ${maskUrl(target)}`);
    return NextResponse.json(
      {
        error: upstream.status === 458
          ? "Toutes les connexions de l'abonnement sont utilisées (code 458). Fermez les autres lectures, attendez une minute, puis réessayez."
          : `Le fournisseur a refusé la connexion (Code HTTP ${upstream.status}).`,
      },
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
  // Réserve continue pour les films, les segments et le direct.
  const source = upstream.url || target;
  // Direct continu (.ts sans taille annoncée) : une fin de flux est une coupure.
  const live = !upstream.headers.get("content-length") && !range && /\/live\/[^/]+\/[^/]+\/\d+\.ts$/i.test(new URL(target.replace(/\.m3u8$/i, ".ts")).pathname)
    && (sp.get("f") === "ts" || /\.ts$/i.test(new URL(target).pathname));
  const body = withReserve(upstream, source, live, movieSignals.get(upstream) ?? req.signal);
  return new Response(body, { status: upstream.status, headers });
}
