import { NextRequest, NextResponse } from "next/server";
import { getAdminUser } from "@/lib/auth";
import { getPlaylist } from "@/lib/db";
import { syncPlaylist } from "@/lib/syncPlaylist";
import { categorizeAndCreateFrenchGroup } from "@/lib/mistralAi";

export const maxDuration = 300;

export async function POST(_req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const admin = await getAdminUser();
  if (!admin) return NextResponse.json({ error: "Admin requis" }, { status: 403 });
  const { id } = await ctx.params;
  const p = await getPlaylist(Number(id));
  if (!p) return NextResponse.json({ error: "Introuvable" }, { status: 404 });
  try {
    const stats = await syncPlaylist(p);
    void categorizeAndCreateFrenchGroup(admin.id).catch((err) => console.error("Mistral AI background error:", err));
    return NextResponse.json({ ok: true, stats });
  } catch (e: any) {
    return NextResponse.json({ error: e.message ?? "Échec du rafraîchissement" }, { status: 502 });
  }
}
