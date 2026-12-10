import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { revokeClientLogins, revokeOtherSessions } from "@/lib/db";

export async function POST() {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Non authentifié" }, { status: 401 });
  if (user.role === "client") await revokeClientLogins(user.id, user.jti);
  else await revokeOtherSessions(user.id, user.jti);
  return NextResponse.json({ ok: true });
}
