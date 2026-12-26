import { NextRequest, NextResponse } from "next/server";
import { isVodEnabledForClient } from "@/lib/db";
import { resolveWatch } from "@/lib/catalog";
import { signTarget, toPlaybackUrl } from "@/lib/stream";
import { authenticateAppRequest, appUnauthorized } from "@/lib/app-api";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const user = await authenticateAppRequest(req);
  if (!user) return appUnauthorized();
  const contentId = req.nextUrl.searchParams.get("id");
  if (!contentId) return NextResponse.json({ error: "ID de contenu manquant" }, { status: 400 });

  const resolved = await resolveWatch(contentId, user);
  if (!resolved) return NextResponse.json({ error: "Contenu introuvable ou non autorisé" }, { status: 404 });
  if (user.role === "client" && resolved.kind !== "live" && !(await isVodEnabledForClient(user.id))) {
    return NextResponse.json({ error: "La VOD n'est pas activée pour ce compte." }, { status: 403 });
  }

  // Application Android : films et épisodes gardent leur extension réelle (mkv lu directement).
  const target = resolved.kind === "live" ? toPlaybackUrl(resolved.url, resolved.kind) : resolved.url;
  const playbackUrl = signTarget(target, {
    userId: user.id,
    appTokenHash: user.tokenHash,
  });
  return NextResponse.json({ id: contentId, title: resolved.title, playbackUrl });
}
