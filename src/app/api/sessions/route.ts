import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { listSessions } from "@/lib/db";

export async function GET() {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Non authentifié" }, { status: 401 });
  const sessions = await listSessions(user.id);
  return NextResponse.json({
    sessions: sessions.map((s) => ({
      jti: s.jti, device: s.device, ip: s.ip, createdAt: s.created_at, revoked: s.revoked, current: s.jti === user.jti,
    })),
  });
}
