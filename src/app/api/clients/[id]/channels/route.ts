import { NextRequest, NextResponse } from "next/server";
import { getAdminUser } from "@/lib/auth";
import { getUserById, getClientChannelUrls, setClientChannels, getClientMaxChannels } from "@/lib/db";
import { getAllChannels } from "@/lib/catalog";
import { emitRealtimeEvent } from "@/lib/realtime";

export async function GET(_req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  if (!(await getAdminUser())) return NextResponse.json({ error: "Admin requis" }, { status: 403 });
  const { id } = await ctx.params;
  const u = await getUserById(Number(id));
  if (!u || u.role !== "client") return NextResponse.json({ error: "Client introuvable" }, { status: 404 });
  const all = await getAllChannels();
  const allowed = new Set(await getClientChannelUrls(u.id));
  const maxChannels = await getClientMaxChannels(u.id);
  return NextResponse.json({
    maxChannels,
    channels: all.map((c) => ({ id: c.id, name: c.name, logo: c.logo ?? null, group: c.group ?? null, url: c.url, allowed: allowed.has(c.url) })),
  });
}

export async function PUT(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  if (!(await getAdminUser())) return NextResponse.json({ error: "Admin requis" }, { status: 403 });
  const { id } = await ctx.params;
  const u = await getUserById(Number(id));
  if (!u || u.role !== "client") return NextResponse.json({ error: "Client introuvable" }, { status: 404 });
  const body = await req.json();
  const urls: string[] = Array.isArray(body.urls) ? body.urls.map(String) : [];

  const maxChannels = await getClientMaxChannels(u.id);
  if (urls.length > maxChannels) {
    return NextResponse.json(
      { error: `Quota dépassé : cet abonnement est limité à ${maxChannels} chaînes maximum.` },
      { status: 400 }
    );
  }

  const catalogUrls = new Set((await getAllChannels()).map((c) => c.url));
  const kept = [...new Set(urls)].filter((u) => catalogUrls.has(u));
  await setClientChannels(u.id, kept);

  // Diffusion de l'événement Temps Réel SSE au client concerné et à l'admin
  emitRealtimeEvent({ type: "channel_update", userId: u.id });
  emitRealtimeEvent({ type: "client_list_update" });

  return NextResponse.json({ ok: true, count: kept.length });
}
