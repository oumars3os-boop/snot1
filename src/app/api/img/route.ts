import { providerFetch } from "@/lib/providerFetch";
import { NextRequest, NextResponse } from "next/server";
import { verifyImage } from "@/lib/stream";

export const dynamic = "force-dynamic";

// Relais d'images (affiches/logos en http://) avec fallback transparent 1x1 en cas d'échec (évite les 502 dans la console).
const TRANSPARENT_GIF = Buffer.from("R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7", "base64");

export async function GET(req: NextRequest) {
  const sp = req.nextUrl.searchParams;
  const target = verifyImage(sp.get("u"), sp.get("s"));
  if (!target) {
    return new NextResponse(TRANSPARENT_GIF, {
      status: 200,
      headers: { "Content-Type": "image/gif", "Cache-Control": "public, max-age=3600" },
    });
  }

  try {
    const up = await providerFetch(target, {
      headers: { "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36", Accept: "image/*" },
      redirect: "follow",
      signal: AbortSignal.timeout(6000),
    });

    const type = up.headers.get("content-type") ?? "";
    if (!up.ok || !type.toLowerCase().startsWith("image/")) {
      return new NextResponse(TRANSPARENT_GIF, {
        status: 200,
        headers: { "Content-Type": "image/gif", "Cache-Control": "public, max-age=3600" },
      });
    }

    const len = Number(up.headers.get("content-length") ?? 0);
    if (len > 8 * 1024 * 1024) {
      return new NextResponse(TRANSPARENT_GIF, {
        status: 200,
        headers: { "Content-Type": "image/gif", "Cache-Control": "public, max-age=3600" },
      });
    }

    return new Response(up.body, {
      status: 200,
      headers: { "Content-Type": type, "Cache-Control": "public, max-age=604800, s-maxage=2592000, immutable" },
    });
  } catch {
    // En cas d'échec distant (serveur IPTV éteint ou bloqué), on renvoie un pixel transparent 200 OK
    // pour éviter toute erreur 502 Bad Gateway et nettoyer la console du navigateur.
    return new NextResponse(TRANSPARENT_GIF, {
      status: 200,
      headers: { "Content-Type": "image/gif", "Cache-Control": "public, max-age=3600" },
    });
  }
}
