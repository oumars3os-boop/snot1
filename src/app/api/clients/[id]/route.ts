import { NextRequest, NextResponse } from "next/server";
import { getAdminUser } from "@/lib/auth";
import { deleteUser, getUserById, updateClientExpiration } from "@/lib/db";

export async function DELETE(_req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  if (!(await getAdminUser())) return NextResponse.json({ error: "Admin requis" }, { status: 403 });
  const { id } = await ctx.params;
  const u = await getUserById(Number(id));
  if (!u || u.role !== "client") return NextResponse.json({ error: "Client introuvable" }, { status: 404 });
  await deleteUser(u.id);
  return NextResponse.json({ ok: true });
}

export async function PATCH(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  if (!(await getAdminUser())) return NextResponse.json({ error: "Admin requis" }, { status: 403 });
  const { id } = await ctx.params;
  const body = await req.json().catch(() => ({}));
  const months = Number(body.months ?? 1);
  if (months < 1 || months > 12) return NextResponse.json({ error: "Durée invalide (1 à 12 mois)" }, { status: 400 });
  const u = await getUserById(Number(id));
  if (!u || u.role !== "client") return NextResponse.json({ error: "Client introuvable" }, { status: 404 });
  await updateClientExpiration(u.id, months);
  return NextResponse.json({ ok: true });
}
