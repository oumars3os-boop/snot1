import { NextRequest, NextResponse } from "next/server";
import { headers } from "next/headers";
import { getCurrentUser } from "@/lib/auth";
import { resolveWatch } from "@/lib/catalog";
import { channelVersions } from "@/lib/db";
import { needsRelay, signTarget, toPlaybackUrl } from "@/lib/stream";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Non authentifié" }, { status: 401 });

  const { id } = await params;
  const channel = await resolveWatch(decodeURIComponent(id), user);
  if (!channel || channel.kind !== "live") {
    return NextResponse.json({ error: "Chaîne introuvable ou non autorisée" }, { status: 404 });
  }

  const proto = ((await headers()).get("x-forwarded-proto") ?? "").split(",")[0].trim();
  // ?alt=n : autre version de la même chaîne quand la lecture bloque.
  const alt = Math.max(0, Math.floor(Number(req.nextUrl.searchParams.get("alt")) || 0));
  const versions = alt ? await channelVersions(user.role === "admin" ? null : user.id, decodeURIComponent(id)) : [];
  const source = versions.length ? versions[alt % versions.length] : channel.url;
  const playback = toPlaybackUrl(source, channel.kind);
  const url = user.role === "client" || needsRelay(playback, proto === "https")
    ? signTarget(playback, { userId: user.id, sessionJti: user.jti })
    : playback;
  return NextResponse.json({ url, kind: channel.kind }, { headers: { "Cache-Control": "no-store" } });
}
