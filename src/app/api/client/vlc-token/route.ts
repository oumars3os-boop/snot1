import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { getClientVlcToken, revokeClientVlcToken } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Non authentifié" }, { status: 401 });
  }

  const token = await getClientVlcToken(user.id);
  const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host") ?? "135.126.194.109:3000";
  const protocol = req.headers.get("x-forwarded-proto") ?? "http";
  const playlistUrl = `${protocol}://${host}/api/playlist/${token}`;

  return NextResponse.json({ token, playlistUrl });
}

export async function POST(req: NextRequest) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Non authentifié" }, { status: 401 });
  }

  const token = await revokeClientVlcToken(user.id);
  const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host") ?? "135.126.194.109:3000";
  const protocol = req.headers.get("x-forwarded-proto") ?? "http";
  const playlistUrl = `${protocol}://${host}/api/playlist/${token}`;

  return NextResponse.json({ token, playlistUrl });
}
