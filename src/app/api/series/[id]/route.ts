import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { isVodEnabledForClient } from "@/lib/db";
import { episodeWatchId, getSeriesPage } from "@/lib/catalog";

export const maxDuration = 60;

export async function GET(_req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Non authentifié" }, { status: 401 });
  if (user.role === "client" && !(await isVodEnabledForClient(user.id))) {
    return NextResponse.json({ error: "Cette option n'est pas disponible sur votre compte." }, { status: 403 });
  }
  const { id } = await ctx.params;
  const s = await getSeriesPage(decodeURIComponent(id));
  if (!s) return NextResponse.json({ error: "Série introuvable" }, { status: 404 });
  const pid = s.id.split("::")[1];
  const sid = s.id.split("::")[2];
  return NextResponse.json({
    title: s.title, logo: s.logo ?? null, plot: s.detail.plot ?? null, error: s.providerError ?? null,
    seasons: s.detail.seasons.map((se) => ({
      season: se.season,
      episodes: se.episodes.map((e) => ({ id: episodeWatchId(pid, sid, e), title: e.title, num: e.num })),
    })),
  });
}
