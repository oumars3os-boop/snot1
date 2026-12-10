import { NextRequest, NextResponse } from "next/server";
import { createHash } from "crypto";
import { signTarget, verifyTarget, type StreamAccess } from "@/lib/stream";
import { getActiveAppTokenUser, getActiveSessionUser, getUserById } from "@/lib/db";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

function isManifest(target: string, contentType: string | null): boolean {
  if ((contentType ?? "").toLowerCase().includes("mpegurl")) return true;
  try {
    return new URL(target).pathname.toLowerCase().endsWith(".m3u8");
  } catch {
    return false;
  }
}

function rewriteManifest(text: string, base: string, access: StreamAccess): string {
  const abs = (u: string) => signTarget(new URL(u, base).toString(), access);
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
  const headers: Record<string, string> = {
    "User-Agent": "SNOTV-Relay/1.0",
    "Accept": "video/mp4,video/webm,video/*,*/*;q=0.8",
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
  const verified = verifyTarget(
    sp.get("u"), sp.get("e"), sp.get("s"), sp.get("uid"), sp.get("jti"), sp.get("ath"), sp.get("vth")
  );
  if (!verified) return NextResponse.json({ error: "Lien de lecture invalide ou expiré" }, { status: 403 });
  const { url: target, access } = verified;
  const user = access.sessionJti
    ? await getActiveSessionUser(access.sessionJti, access.userId)
    : access.appTokenHash
      ? (await getActiveAppTokenUser(access.appTokenHash))?.id === access.userId
        ? await getUserById(access.userId)
        : null
      : await getUserById(access.userId);
  if (access.vlcTokenHash && (!user?.vlc_token
    || createHash("sha256").update(user.vlc_token).digest("hex") !== access.vlcTokenHash)) {
    return NextResponse.json({ error: "Jeton VLC révoqué" }, { status: 401 });
  }
  if (!user || (user.role === "client" && user.expires_at && (!Number.isFinite(new Date(user.expires_at).getTime()) || new Date(user.expires_at).getTime() <= Date.now()))) {
    return NextResponse.json({ error: "Compte supprimé ou abonnement expiré" }, { status: 401 });
  }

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
