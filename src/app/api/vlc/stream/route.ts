import { NextRequest, NextResponse } from "next/server";
import { createHash } from "crypto";
import { getUserByVlcToken, getChannelRow, isChannelAllowedForClient } from "@/lib/db";
import { signTarget } from "@/lib/stream";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const sp = req.nextUrl.searchParams;
  const token = sp.get("token") || "";
  const channelId = sp.get("id") || "";

  if (!token || !channelId) {
    return NextResponse.json({ error: "Jeton ou chaîne invalide" }, { status: 400 });
  }

  const user = await getUserByVlcToken(token);
  if (!user || user.role !== "client") {
    return NextResponse.json({ error: "Accès refusé : jeton invalide ou révoqué" }, { status: 403 });
  }

  if (user.expires_at) {
    const expiry = new Date(user.expires_at).getTime();
    if (!Number.isFinite(expiry) || expiry <= Date.now()) {
      return NextResponse.json({ error: "Abonnement expiré" }, { status: 403 });
    }
  }

  const [pid, idx] = channelId.split("::").map(Number);
  const row = await getChannelRow(pid, idx);
  if (!row) {
    return NextResponse.json({ error: "Chaîne introuvable" }, { status: 404 });
  }

  // SÉCURITÉ : Vérifie que la chaîne est bien assignée au client connecté
  const allowed = await isChannelAllowedForClient(user.id, row.url);
  if (!allowed) {
    return NextResponse.json({ error: "Chaîne non autorisée pour votre compte" }, { status: 403 });
  }

  // Rediriger vers l'URL signée HMAC du proxy vidéo
  const vlcTokenHash = createHash("sha256").update(token).digest("hex");
  const targetSigned = signTarget(row.url, { userId: user.id, vlcTokenHash });
  const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host") ?? "135.126.194.109:3000";
  const protocol = req.headers.get("x-forwarded-proto") ?? "http";
  const fullPlaybackUrl = `${protocol}://${host}${targetSigned}`;

  return NextResponse.redirect(fullPlaybackUrl);
}
