import { NextRequest, NextResponse } from "next/server";
import { getClientFavoriteIds, getClientFavoriteUrls, toggleClientFavorite, getChannelRow } from "@/lib/db";
import { emitRealtimeEvent } from "@/lib/realtime";
import { authenticateAppRequest, appUnauthorized } from "@/lib/app-api";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const user = await authenticateAppRequest(req);
  if (!user) return appUnauthorized();
  if (user.role !== "client") return NextResponse.json({ error: "Client requis" }, { status: 403 });
  const [data, ids] = await Promise.all([
    getClientFavoriteUrls(user.id),
    getClientFavoriteIds(user.id),
  ]);
  return NextResponse.json({ isCustomized: data.isCustomized, urls: data.urls, ids });
}

export async function PUT(req: NextRequest) {
  const user = await authenticateAppRequest(req);
  if (!user) return appUnauthorized();
  if (user.role !== "client") return NextResponse.json({ error: "Client requis" }, { status: 403 });

  const body = await req.json().catch(() => ({}));
  let channelUrl = String(body.channelUrl || "").trim();
  if (!channelUrl && body.channelId) {
    const [playlistId, index] = String(body.channelId).split("::").map(Number);
    const row = await getChannelRow(playlistId, index);
    if (row) channelUrl = row.url;
  }
  if (!channelUrl) return NextResponse.json({ error: "URL ou ID de chaîne manquant" }, { status: 400 });

  try {
    const result = await toggleClientFavorite(user.id, channelUrl);
    emitRealtimeEvent({ type: "channel_update", userId: user.id });
    const ids = await getClientFavoriteIds(user.id);
    return NextResponse.json({
      ok: true,
      isFav: result.isFav,
      isCustomized: result.isCustomized,
      urls: result.urls,
      ids,
    });
  } catch (error: any) {
    return NextResponse.json({ error: error.message ?? "Chaîne non autorisée" }, { status: 403 });
  }
}
