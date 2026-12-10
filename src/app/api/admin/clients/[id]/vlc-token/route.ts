import { NextRequest, NextResponse } from "next/server";
import { getAdminUser } from "@/lib/auth";
import { getUserById, getClientVlcToken, revokeClientVlcToken } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function GET(_req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  if (!(await getAdminUser())) return NextResponse.json({ error: "Admin requis" }, { status: 403 });
  const { id } = await ctx.params;
  const u = await getUserById(Number(id));
  if (!u || u.role !== "client") return NextResponse.json({ error: "Client introuvable" }, { status: 404 });

  const token = await getClientVlcToken(u.id);
  return NextResponse.json({ token });
}

export async function POST(_req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  if (!(await getAdminUser())) return NextResponse.json({ error: "Admin requis" }, { status: 403 });
  const { id } = await ctx.params;
  const u = await getUserById(Number(id));
  if (!u || u.role !== "client") return NextResponse.json({ error: "Client introuvable" }, { status: 404 });

  const token = await revokeClientVlcToken(u.id);
  return NextResponse.json({ token, revoked: true });
}
