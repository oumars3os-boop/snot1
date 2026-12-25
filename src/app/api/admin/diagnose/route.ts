import { NextRequest, NextResponse } from "next/server";
import { getAdminUser } from "@/lib/auth";
import { resolveWatch } from "@/lib/catalog";
import { diagnose, recentFailures } from "@/lib/diagnose";
import { toPlaybackUrl } from "@/lib/stream";
import { IPTV_USER_AGENT } from "@/lib/userAgent";
import { q, ensureDb } from "@/lib/db";

export const dynamic = "force-dynamic";

// ?id=… : teste une chaîne. Sans id : derniers refus rencontrés par les lecteurs.
export async function GET(req: NextRequest) {
  const admin = await getAdminUser();
  if (!admin) return NextResponse.json({ error: "Admin requis" }, { status: 403 });
  const id = req.nextUrl.searchParams.get("id");
  if (!id) {
    await ensureDb();
    const failures = await Promise.all(recentFailures().map(async (f) => {
      const [channel] = f.streamId ? await q(`SELECT name FROM playlist_channels WHERE url LIKE ? OR url LIKE ? LIMIT 1`, [`%/${f.streamId}.%`, `%/${f.streamId}`]) : [];
      const [user] = await q(`SELECT * FROM users WHERE id = ?`, [f.userId]);
      return { at: f.at, reason: f.reason, channel: (channel?.name as string) ?? `flux ${f.streamId}`, client: (user?.phone as string) || `compte n° ${f.userId}` };
    }));
    return NextResponse.json({ failures });
  }
  const item = await resolveWatch(id, admin);
  if (!item) return NextResponse.json({ error: "Chaîne introuvable (playlist désactivée ou actualisée)." }, { status: 404 });
  return NextResponse.json(await diagnose(toPlaybackUrl(item.url, item.kind), IPTV_USER_AGENT));
}
