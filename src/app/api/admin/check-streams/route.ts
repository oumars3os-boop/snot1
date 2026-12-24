import { NextResponse } from "next/server";
import { getAdminUser } from "@/lib/auth";
import { listUrlsToCheck, saveChannelHealth } from "@/lib/db";
import { checkStream } from "@/lib/streamCheck";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

// Un lot par appel (environ 40 s). Un seul flux à la fois : beaucoup d'abonnements
// IPTV n'autorisent qu'une connexion.
export async function POST() {
  if (!(await getAdminUser())) return NextResponse.json({ error: "Admin requis" }, { status: 403 });
  try {
    const urls = await listUrlsToCheck();
    const start = Date.now();
    let checked = 0, working = 0;
    for (const url of urls) {
      if (Date.now() - start > 40000) break;
      const score = await checkStream(url);
      await saveChannelHealth(url, score);
      checked++;
      if (score > 0) working++;
    }
    return NextResponse.json({ checked, working, remaining: urls.length - checked });
  } catch (error) {
    console.error("Test des flux :", error);
    return NextResponse.json({ error: "Test des flux impossible." }, { status: 500 });
  }
}
