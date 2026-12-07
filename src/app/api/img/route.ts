import { NextRequest, NextResponse } from "next/server";
import { verifyImage } from "@/lib/stream";

export const dynamic = "force-dynamic";

// Relais d'images (affiches/logos en http://). URL signée par le serveur ; mise en cache longue → rapide.
export async function GET(req: NextRequest) {
  const sp = req.nextUrl.searchParams;
  const target = verifyImage(sp.get("u"), sp.get("s"));
  if (!target) return new NextResponse("Lien invalide", { status: 403 });
  try {
    const up = await fetch(target, {
      headers: { "User-Agent": "Mozilla/5.0", Accept: "image/*" },
      redirect: "follow",
      signal: AbortSignal.timeout(8000),
    });
    const type = up.headers.get("content-type") ?? "";
    if (!up.ok || !type.toLowerCase().startsWith("image/")) return new NextResponse("Image introuvable", { status: 404 });
    const len = Number(up.headers.get("content-length") ?? 0);
    if (len > 8 * 1024 * 1024) return new NextResponse("Image trop lourde", { status: 413 });
    return new Response(up.body, {
      status: 200,
      headers: { "Content-Type": type, "Cache-Control": "public, max-age=604800, s-maxage=2592000, immutable" },
    });
  } catch {
    return new NextResponse("Image injoignable", { status: 502 });
  }
}
