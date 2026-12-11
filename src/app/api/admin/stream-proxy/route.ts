import { NextRequest, NextResponse } from "next/server";
import { getAdminUser } from "@/lib/auth";
import { getAllChannels } from "@/lib/catalog";
import { signTarget, toPlaybackUrl } from "@/lib/stream";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const admin = await getAdminUser();
  if (!admin) {
    return NextResponse.json({ error: "Admin requis" }, { status: 403 });
  }

  const url = req.nextUrl.searchParams.get("url");
  if (!url) {
    return NextResponse.json({ error: "URL manquante" }, { status: 400 });
  }

  // Vérifier que l'URL existe dans le catalogue
  const allChannels = await getAllChannels();
  const exists = allChannels.some((c) => c.url === url);
  if (!exists) {
    return NextResponse.json({ error: "URL non autorisée" }, { status: 403 });
  }

  const playbackUrl = toPlaybackUrl(url, "live");
  const ticket = signTarget(playbackUrl, { userId: admin.id, sessionJti: admin.jti });
  return NextResponse.json({ ticket });
}
