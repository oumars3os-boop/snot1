import { NextRequest, NextResponse } from "next/server";
import { getUserByVlcToken, queryChannelsPage } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest, ctx: { params: Promise<{ token: string }> }) {
  const { token } = await ctx.params;
  const user = await getUserByVlcToken(token);

  // Sécurité : Refus si le client est introuvable, suspendu ou expiré
  if (!user || user.role !== "client") {
    return NextResponse.json({ error: "Accès refusé ou playlist révoquée" }, { status: 403 });
  }

  if (user.expires_at) {
    const expiry = new Date(user.expires_at).getTime();
    if (!Number.isFinite(expiry) || expiry <= Date.now()) {
      return NextResponse.json({ error: "Abonnement expiré" }, { status: 403 });
    }
  }

  // Récupérer UNIQUEMENT les chaînes assignées à ce client
  const res = await queryChannelsPage({ clientId: user.id, limit: 20000, offset: 0 });
  const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host") ?? "135.126.194.109:3000";
  const protocol = req.headers.get("x-forwarded-proto") ?? "http";
  const baseUrl = `${protocol}://${host}`;

  let m3u = "#EXTM3U\n";

  for (const c of res.items) {
    const logoAttr = c.logo ? ` tvg-logo="${c.logo}"` : "";
    const groupAttr = c.group ? ` group-title="${c.group}"` : "";
    const streamUrl = `${baseUrl}/api/vlc/stream?token=${token}&id=${encodeURIComponent(c.id)}`;
    m3u += `#EXTINF:-1 tvg-name="${c.name}"${logoAttr}${groupAttr},${c.name}\n${streamUrl}\n`;
  }

  return new Response(m3u, {
    status: 200,
    headers: {
      "Content-Type": "audio/x-mpegurl; charset=utf-8",
      "Content-Disposition": `attachment; filename="snotv_playlist_${user.id}.m3u"`,
      "Cache-Control": "no-store, no-cache, must-revalidate",
    },
  });
}
