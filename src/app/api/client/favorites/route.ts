import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { getClientFavoriteIds, getClientFavoriteUrls, toggleClientFavorite, getChannelRow } from "@/lib/db";
import { emitRealtimeEvent } from "@/lib/realtime";

export const dynamic = "force-dynamic";

export async function GET() {
  const user = await getCurrentUser();
  if (!user || user.role !== "client") {
    return NextResponse.json({ error: "Client requis" }, { status: 401 });
  }

  const data = await getClientFavoriteUrls(user.id);
  const ids = await getClientFavoriteIds(user.id);
  return NextResponse.json({ isCustomized: data.isCustomized, urls: data.urls, ids });
}

export async function PUT(req: NextRequest) {
  const user = await getCurrentUser();
  if (!user || user.role !== "client") {
    return NextResponse.json({ error: "Client requis" }, { status: 401 });
  }

  const body = await req.json().catch(() => ({}));
  let channelUrl = String(body.channelUrl || "").trim();

  if (!channelUrl && body.channelId) {
    const [pid, idx] = String(body.channelId).split("::").map(Number);
    const row = await getChannelRow(pid, idx);
    if (row) channelUrl = row.url;
  }

  if (!channelUrl) {
    return NextResponse.json({ error: "URL ou ID de chaîne manquant" }, { status: 400 });
  }

  try {
    const res = await toggleClientFavorite(user.id, channelUrl);
    emitRealtimeEvent({ type: "channel_update", userId: user.id });
    const ids = await getClientFavoriteIds(user.id);
    return NextResponse.json({ ok: true, isFav: res.isFav, isCustomized: res.isCustomized, urls: res.urls, ids });
  } catch (e: any) {
    return NextResponse.json({ error: e.message ?? "Chaîne non autorisée" }, { status: 403 });
  }
}
