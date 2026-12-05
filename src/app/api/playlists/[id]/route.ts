import { NextRequest, NextResponse } from "next/server";
import { getAdminUser } from "@/lib/auth";
import { getPlaylist, deletePlaylist } from "@/lib/db";

export async function DELETE(_req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  if (!(await getAdminUser())) return NextResponse.json({ error: "Admin requis" }, { status: 403 });
  const { id } = await ctx.params;
  const p = await getPlaylist(Number(id));
  if (!p) return NextResponse.json({ error: "Introuvable" }, { status: 404 });
  await deletePlaylist(p.id);
  return NextResponse.json({ ok: true });
}
