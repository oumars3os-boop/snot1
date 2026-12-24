import { NextRequest, NextResponse } from "next/server";
import { getAdminUser } from "@/lib/auth";
import { getPlaylist, deletePlaylist, setPlaylistAddress } from "@/lib/db";
import { isKnownServer } from "@/lib/servers";

export async function DELETE(_req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  if (!(await getAdminUser())) return NextResponse.json({ error: "Admin requis" }, { status: 403 });
  const { id } = await ctx.params;
  const p = await getPlaylist(Number(id));
  if (!p) return NextResponse.json({ error: "Introuvable" }, { status: 404 });
  await deletePlaylist(p.id);
  return NextResponse.json({ ok: true });
}

export async function PATCH(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  if (!(await getAdminUser())) return NextResponse.json({ error: "Admin requis" }, { status: 403 });
  const { id } = await ctx.params;
  const p = await getPlaylist(Number(id));
  if (!p) return NextResponse.json({ error: "Introuvable" }, { status: 404 });
  const body = await req.json().catch(() => ({}));
  if (body.address !== null && !isKnownServer(body.address)) {
    return NextResponse.json({ error: "Adresse inconnue." }, { status: 400 });
  }
  await setPlaylistAddress(p.id, body.address);
  return NextResponse.json({ ok: true });
}
