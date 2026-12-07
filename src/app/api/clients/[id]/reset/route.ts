import { NextRequest, NextResponse } from "next/server";
import { getAdminUser, hashPassword } from "@/lib/auth";
import { getUserById, updateUserPassword, revokeOtherSessions } from "@/lib/db";

export async function POST(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  if (!(await getAdminUser())) return NextResponse.json({ error: "Admin requis" }, { status: 403 });
  const { id } = await ctx.params;
  const u = await getUserById(Number(id));
  if (!u || u.role !== "client") return NextResponse.json({ error: "Client introuvable" }, { status: 404 });
  const body = await req.json();
  const password = String(body.password ?? "");
  if (password.length < 6) return NextResponse.json({ error: "Mot de passe trop court (6 min)" }, { status: 400 });
  await updateUserPassword(u.id, await hashPassword(password));
  await revokeOtherSessions(u.id, null); // le client doit se reconnecter avec le nouveau mot de passe
  return NextResponse.json({ ok: true });
}
