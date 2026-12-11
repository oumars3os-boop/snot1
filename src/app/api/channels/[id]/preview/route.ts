import { NextRequest, NextResponse } from "next/server";
import { headers } from "next/headers";
import { getCurrentUser } from "@/lib/auth";
import { resolveWatch } from "@/lib/catalog";
import { needsRelay, signTarget, toPlaybackUrl } from "@/lib/stream";

export const dynamic = "force-dynamic";

export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Non authentifié" }, { status: 401 });

  const { id } = await params;
  const channel = await resolveWatch(decodeURIComponent(id), user);
  if (!channel || channel.kind !== "live") {
    return NextResponse.json({ error: "Chaîne introuvable ou non autorisée" }, { status: 404 });
  }

  const proto = ((await headers()).get("x-forwarded-proto") ?? "").split(",")[0].trim();
  const playback = toPlaybackUrl(channel.url, channel.kind);
  const url = user.role === "client" || needsRelay(playback, proto === "https")
    ? signTarget(playback, { userId: user.id, sessionJti: user.jti })
    : playback;
  return NextResponse.json({ url, kind: channel.kind }, { headers: { "Cache-Control": "no-store" } });
}
