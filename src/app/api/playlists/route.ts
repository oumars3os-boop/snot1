import { NextRequest, NextResponse } from "next/server";
import { getAdminUser } from "@/lib/auth";
import { createPlaylist, deletePlaylist, listPlaylistsWithCounts, setPlaylistAddress } from "@/lib/db";
import { isKnownServer } from "@/lib/servers";
import { syncPlaylist } from "@/lib/syncPlaylist";
import { categorizeAndCreateFrenchGroup } from "@/lib/mistralAi";

export const maxDuration = 300; // la synchronisation d'un gros catalogue peut prendre plus d'une minute

export async function GET() {
  if (!(await getAdminUser())) return NextResponse.json({ error: "Admin requis" }, { status: 403 });
  try {
    return NextResponse.json({ playlists: await listPlaylistsWithCounts() }); // compteurs en 1 requête (avant : tout le catalogue chargé)
  } catch (e: any) {
    return NextResponse.json({ error: e.message ?? "Erreur base de données" }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  const admin = await getAdminUser();
  if (!admin) return NextResponse.json({ error: "Admin requis" }, { status: 403 });
  try {
    const body = await req.json().catch(() => ({}));
    const type = String(body.type ?? "");
    if (!["api", "url", "text"].includes(type)) return NextResponse.json({ error: "type invalide" }, { status: 400 });
    if (type === "api" && !(body.server && body.username && body.password)) return NextResponse.json({ error: "Serveur, identifiant et mot de passe requis" }, { status: 400 });
    if (type === "url" && !/^https?:\/\//i.test(String(body.url ?? ""))) return NextResponse.json({ error: "URL M3U invalide (http:// ou https://)" }, { status: 400 });
    if (type === "text" && !String(body.text ?? "").includes("#EXTINF")) return NextResponse.json({ error: "Texte M3U invalide (#EXTINF introuvable)" }, { status: 400 });
    const name = String(body.name ?? "").trim() || (type === "api" ? body.server : type === "url" ? body.url : "Liste texte");
    const p = await createPlaylist({
      name,
      type,
      url: type === "url" ? String(body.url).trim() : null,
      server: type === "api" ? String(body.server).trim() : null,
      username: type === "api" ? String(body.username).trim() : null,
      password: type === "api" ? String(body.password).trim() : null,
      raw: type === "text" ? String(body.text ?? "") : null,
    });
    try {
      if (isKnownServer(body.address)) await setPlaylistAddress(p.id, body.address);
      const stats = await syncPlaylist(p); // synchronise immédiatement le catalogue
      void categorizeAndCreateFrenchGroup(admin.id).catch((err) => console.error("Mistral AI background error:", err));
      return NextResponse.json({ ok: true, id: p.id, stats });
    } catch (e: any) {
      await deletePlaylist(p.id); // pas de playlist vide si la synchronisation échoue
      return NextResponse.json({ error: `Synchronisation impossible : ${e.message ?? "erreur"}` }, { status: 502 });
    }
  } catch (e: any) {
    return NextResponse.json({ error: e.message ?? "Erreur" }, { status: 500 });
  }
}
