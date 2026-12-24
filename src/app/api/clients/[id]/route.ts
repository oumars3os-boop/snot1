import { NextRequest, NextResponse } from "next/server";
import { getAdminUser } from "@/lib/auth";
import { deleteUser, getUserById, updateClientExpiration, updateClientVod, setClientTest24h } from "@/lib/db";

export async function DELETE(_req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  if (!(await getAdminUser())) return NextResponse.json({ error: "Admin requis" }, { status: 403 });
  const { id } = await ctx.params;
  const u = await getUserById(Number(id));
  if (!u) return NextResponse.json({ error: "Compte introuvable" }, { status: 404 });
  if (u.role === "admin") {
    return NextResponse.json({ error: "Le compte administrateur ne peut pas être supprimé." }, { status: 403 });
  }
  await deleteUser(u.id);
  return NextResponse.json({ ok: true });
}

export async function PATCH(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  if (!(await getAdminUser())) return NextResponse.json({ error: "Admin requis" }, { status: 403 });
  const { id } = await ctx.params;
  const body = await req.json().catch(() => ({}));
  const u = await getUserById(Number(id));
  if (!u || u.role !== "client") return NextResponse.json({ error: "Client introuvable" }, { status: 404 });

  if (body.action === "test24h") {
    await setClientTest24h(u.id);
  }
  if (body.months !== undefined) {
    const months = Number(body.months);
    if (!Number.isInteger(months) || months < 1 || months > 12) return NextResponse.json({ error: "Durée invalide (1 à 12 mois)" }, { status: 400 });
    await updateClientExpiration(u.id, months);
  }
  if (body.vodEnabled !== undefined) {
    await updateClientVod(u.id, Boolean(body.vodEnabled));
  }
  return NextResponse.json({ ok: true });
}
