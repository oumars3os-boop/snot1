import { NextRequest, NextResponse } from "next/server";
import { getAdminUser } from "@/lib/auth";
import { getUserById, getClientChannelUrls, setClientChannels } from "@/lib/db";
import { getAllChannels } from "@/lib/catalog";

// GET : toutes les chaînes avec drapeau "allowed" pour ce client.
// PUT : remplace la sélection du client (URL de flux ; filtrées sur le catalogue actuel).
export async function GET(_req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  if (!(await getAdminUser())) return NextResponse.json({ error: "Admin requis" }, { status: 403 });
  const { id } = await ctx.params;
  const u = await getUserById(Number(id));
  if (!u || u.role !== "client") return NextResponse.json({ error: "Client introuvable" }, { status: 404 });
  const all = await getAllChannels();
  const allowed = new Set(await getClientChannelUrls(u.id));
  return NextResponse.json({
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
  const catalogUrls = new Set((await getAllChannels()).map((c) => c.url));
  const kept = [...new Set(urls)].filter((u) => catalogUrls.has(u)); // on ignore les URL inconnues
  await setClientChannels(u.id, kept);
  return NextResponse.json({ ok: true, count: kept.length });
}
