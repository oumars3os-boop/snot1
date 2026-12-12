import { NextRequest, NextResponse } from "next/server";
import { authenticateAppRequest, appUnauthorized } from "@/lib/app-api";
import { isVodEnabledForClient } from "@/lib/db";
import { episodeWatchId, getSeriesPage } from "@/lib/catalog";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const user = await authenticateAppRequest(req);
  if (!user) return appUnauthorized();
  if (user.role === "client" && !(await isVodEnabledForClient(user.id))) {
    return NextResponse.json({ error: "Cette option n'est pas disponible sur votre compte." }, { status: 403 });
  }
  const { id } = await ctx.params;
  const series = await getSeriesPage(decodeURIComponent(id));
  if (!series) return NextResponse.json({ error: "Série introuvable." }, { status: 404 });
  const [, playlistId, seriesId] = series.id.split("::");
  return NextResponse.json({
    title: series.title,
    logo: series.logo ?? null,
    plot: series.detail.plot ?? null,
    error: series.providerError ?? null,
    seasons: series.detail.seasons.map((season) => ({
      season: season.season,
      episodes: season.episodes.map((episode) => ({
        id: episodeWatchId(playlistId, seriesId, episode),
        title: episode.title,
        num: episode.num,
      })),
    })),
  });
}
