import { NextRequest, NextResponse } from "next/server";
import { headers } from "next/headers";
import { getCurrentUser } from "@/lib/auth";
import { episodeWatchId, getSeriesPage, resolveWatch } from "@/lib/catalog";
import { isVodEnabledForClient } from "@/lib/db";
import { needsRelay, signTarget, toPlaybackUrl } from "@/lib/stream";

export const dynamic = "force-dynamic";

// Film ou épisode : adresse de lecture, et (?list=1) la liste des épisodes de la série.
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Non authentifié" }, { status: 401 });
  if (user.role === "client" && !(await isVodEnabledForClient(user.id))) {
    return NextResponse.json({ error: "Option non disponible" }, { status: 403 });
  }
  const { id } = await params;
  const watchId = decodeURIComponent(id);
  const noStore = { headers: { "Cache-Control": "no-store" } };

  if (req.nextUrl.searchParams.get("list") === "1") {
    const [kind, pid, sid] = watchId.split("::");
    if (kind !== "ep") return NextResponse.json({ episodes: [] }, noStore);
    const serie = await getSeriesPage(`series::${pid}::${sid}`);
    const episodes = (serie?.detail.seasons ?? []).flatMap((s) =>
      s.episodes.map((e) => ({ id: episodeWatchId(pid, sid, e), label: `S${e.season} E${e.num} · ${e.title}` })),
    );
    return NextResponse.json({ episodes }, noStore);
  }

  const item = await resolveWatch(watchId, user);
  if (!item || item.kind === "live") return NextResponse.json({ error: "Vidéo introuvable" }, { status: 404 });
  const proto = ((await headers()).get("x-forwarded-proto") ?? "").split(",")[0].trim();
  const playback = toPlaybackUrl(item.url, item.kind);
  const url = user.role === "client" || needsRelay(playback, proto === "https")
    ? signTarget(playback, { userId: user.id, sessionJti: user.jti })
    : playback;
  return NextResponse.json({ url, title: item.title }, noStore);
}
