import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { revokeOtherSessions } from "@/lib/db";

export async function POST() {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Non authentifié" }, { status: 401 });
  await revokeOtherSessions(user.id, user.jti);
  return NextResponse.json({ ok: true });
}
