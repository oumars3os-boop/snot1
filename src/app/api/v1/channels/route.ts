import { NextRequest, NextResponse } from "next/server";
import { getActiveAppTokenUser, queryChannelsPage } from "@/lib/db";
import { createHash } from "crypto";

export const dynamic = "force-dynamic";

async function authenticateBearerToken(req: NextRequest) {
  const authHeader = req.headers.get("authorization") || "";
  if (!authHeader.startsWith("Bearer ")) return null;
  const rawToken = authHeader.substring(7).trim();
  if (!rawToken) return null;

  const tokenHash = createHash("sha256").update(rawToken).digest("hex");
  return getActiveAppTokenUser(tokenHash);
}

export async function GET(req: NextRequest) {
  const user = await authenticateBearerToken(req);
  if (!user) {
    return NextResponse.json({ error: "Accès non autorisé : jeton Bearer invalide ou expiré" }, { status: 401 });
  }

  const cid = user.role === "admin" ? null : user.id;
  const res = await queryChannelsPage({ clientId: cid, limit: 20000, offset: 0 });

  return NextResponse.json({
    total: res.total,
    channels: res.items,
  });
}
