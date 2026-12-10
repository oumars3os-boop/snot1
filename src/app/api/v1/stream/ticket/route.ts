import { NextRequest, NextResponse } from "next/server";
import { getActiveAppTokenUser, getChannelRow, isChannelAllowedForClient } from "@/lib/db";
import { signTarget } from "@/lib/stream";
import { createHash } from "crypto";

export const dynamic = "force-dynamic";

async function authenticateBearerToken(req: NextRequest) {
  const authHeader = req.headers.get("authorization") || "";
  if (!authHeader.startsWith("Bearer ")) return null;
  const rawToken = authHeader.substring(7).trim();
  if (!rawToken) return null;

  const tokenHash = createHash("sha256").update(rawToken).digest("hex");
  const user = await getActiveAppTokenUser(tokenHash);
  return user ? { ...user, tokenHash } : null;
}

export async function GET(req: NextRequest) {
  const user = await authenticateBearerToken(req);
  if (!user) {
    return NextResponse.json({ error: "Accès non autorisé : jeton Bearer invalide ou expiré" }, { status: 401 });
  }

  const channelId = req.nextUrl.searchParams.get("id");
  if (!channelId) {
    return NextResponse.json({ error: "ID de chaîne manquant" }, { status: 400 });
  }

  const [pid, idx] = channelId.split("::").map(Number);
  const row = await getChannelRow(pid, idx);
  if (!row) {
    return NextResponse.json({ error: "Chaîne introuvable" }, { status: 404 });
  }

  if (user.role !== "admin") {
    const allowed = await isChannelAllowedForClient(user.id, row.url);
    if (!allowed) {
      return NextResponse.json({ error: "Chaîne non autorisée pour votre compte" }, { status: 403 });
    }
  }

  const playbackUrl = signTarget(row.url, { userId: user.id, appTokenHash: user.tokenHash });
  return NextResponse.json({
    id: channelId,
    title: row.name,
    playbackUrl,
  });
}
