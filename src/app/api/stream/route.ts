import { NextRequest, NextResponse } from "next/server";
import { signTarget, verifyTarget } from "@/lib/stream";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

const UA = "SNOT/1.8";

function isManifest(target: string, contentType: string | null): boolean {
  if ((contentType ?? "").toLowerCase().includes("mpegurl")) return true;
  try {
    return new URL(target).pathname.toLowerCase().endsWith(".m3u8");
  } catch {
    return false;
  }
}

// Réécrit une liste HLS : chaque segment / sous-liste repasse par le relais (adresse signée).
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

// Relais de lecture : l'utilisateur doit être connecté (contrôlé par le proxy Next) et l'adresse doit être signée.
export async function GET(req: NextRequest) {
  const sp = req.nextUrl.searchParams;
  const target = verifyTarget(sp.get("u"), sp.get("e"), sp.get("s"));
  if (!target) return NextResponse.json({ error: "Lien de lecture invalide ou expiré" }, { status: 403 });

  const range = req.headers.get("range");
  let upstream: Response;
  try {
    upstream = await fetch(target, {
      headers: { "User-Agent": UA, ...(range ? { Range: range } : {}) },
      redirect: "follow",
      cache: "no-store",
      signal: req.signal,
    });
  } catch {
    return NextResponse.json({ error: "Flux injoignable" }, { status: 502 });
  }
  if (!upstream.ok && upstream.status !== 206) {
    return NextResponse.json({ error: `Le fournisseur a répondu ${upstream.status}` }, { status: 502 });
  }

  const ctype = upstream.headers.get("content-type");
  if (isManifest(upstream.url || target, ctype)) {
    const body = rewriteManifest(await upstream.text(), upstream.url || target);
    return new Response(body, {
      status: 200,
      headers: { "Content-Type": "application/vnd.apple.mpegurl", "Cache-Control": "no-store" },
    });
  }

  const headers = new Headers({ "Cache-Control": "private, no-store" });
  for (const h of ["content-type", "content-range", "accept-ranges"]) {
    const v = upstream.headers.get(h);
    if (v) headers.set(h, v);
  }
  // fetch décompresse automatiquement : la longueur d'origine ne serait plus exacte
  if (!upstream.headers.get("content-encoding")) {
    const len = upstream.headers.get("content-length");
    if (len) headers.set("content-length", len);
  }
  return new Response(upstream.body, { status: upstream.status, headers });
}
