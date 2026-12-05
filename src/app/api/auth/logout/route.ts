import { NextResponse } from "next/server";
import { getCurrentUser, clearSessionCookie } from "@/lib/auth";
import { revokeSession } from "@/lib/db";

export async function POST() {
  const user = await getCurrentUser();
  if (user) await revokeSession(user.jti);
  await clearSessionCookie();
  return NextResponse.json({ ok: true });
}
