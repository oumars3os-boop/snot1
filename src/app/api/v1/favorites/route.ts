import { NextRequest, NextResponse } from "next/server";
import { getActiveAppTokenUser, getClientFavoriteUrls, toggleClientFavorite, getChannelRow } from "@/lib/db";
import { emitRealtimeEvent } from "@/lib/realtime";
import { createHash } from "crypto";

export const dynamic = "force-dynamic";

async function authenticateBearerToken(req: NextRequest) {
  const authHeader = req.headers.get("authorization") || "";
  if (!authHeader.startsWith("Bearer ")) return null;
  const rawToken = authHeader.substring(7).trim();
  if (!rawToken) return null;

  const tokenHash = createHash("sha256").update(rawToken).digest("hex");
  return getActiveAppTokenUser(tokenHash);
}

export async function GET(req: NextRequest) {
  const user = await authenticateBearerToken(req);
  if (!user || user.role !== "client") {
    return NextResponse.json({ error: "Client requis" }, { status: 401 });
  }

  const data = await getClientFavoriteUrls(user.id);
  return NextResponse.json({ isCustomized: data.isCustomized, urls: data.urls });
}

export async function PUT(req: NextRequest) {
  const user = await authenticateBearerToken(req);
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
    return NextResponse.json({ ok: true, isFav: res.isFav, isCustomized: res.isCustomized, urls: res.urls });
  } catch (e: any) {
    return NextResponse.json({ error: e.message ?? "Chaîne non autorisée" }, { status: 403 });
  }
}
