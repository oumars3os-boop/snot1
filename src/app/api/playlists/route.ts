import { NextRequest, NextResponse } from "next/server";
import { getAdminUser } from "@/lib/auth";
import { createPlaylist, deletePlaylist, listPlaylists, listPlaylistChannels, listXtreamItems } from "@/lib/db";
import { syncPlaylist } from "@/lib/syncPlaylist";

export const maxDuration = 60; // la synchronisation d'un gros catalogue peut dépasser 10 s

export async function GET() {
  if (!(await getAdminUser())) return NextResponse.json({ error: "Admin requis" }, { status: 403 });
  const playlists = await listPlaylists();
  const out = [];
  for (const p of playlists) {
    const ch = await listPlaylistChannels(p.id);
    const movies = await listXtreamItems(p.id, "movie");
    const series = await listXtreamItems(p.id, "series");
    out.push({ id: p.id, name: p.name, type: p.type, url: p.url, server: p.server, active: p.active, createdAt: p.created_at, channelCount: ch.length, movieCount: movies.length, seriesCount: series.length });
  }
  return NextResponse.json({ playlists: out });
}

export async function POST(req: NextRequest) {
  if (!(await getAdminUser())) return NextResponse.json({ error: "Admin requis" }, { status: 403 });
  try {
    const body = await req.json();
    const type = String(body.type ?? "");
    if (!["api", "url", "text"].includes(type)) return NextResponse.json({ error: "type invalide" }, { status: 400 });
    if (type === "api" && !(body.server && body.username && body.password)) return NextResponse.json({ error: "Serveur, identifiant et mot de passe requis" }, { status: 400 });
    if (type === "url" && !/^https?:\/\//i.test(String(body.url ?? ""))) return NextResponse.json({ error: "URL M3U invalide (http:// ou https://)" }, { status: 400 });
    if (type === "text" && !String(body.text ?? "").includes("#EXTINF")) return NextResponse.json({ error: "Texte M3U invalide (#EXTINF introuvable)" }, { status: 400 });
    const name = String(body.name ?? "").trim() || (type === "api" ? body.server : type === "url" ? body.url : "Liste texte");
    const p = await createPlaylist({
      name,
      type,
      url: body.url ?? null,
      server: body.server ?? null,
      username: body.username ?? null,
      password: body.password ?? null,
      raw: type === "text" ? String(body.text ?? "") : null,
    });
    try {
      const stats = await syncPlaylist(p); // synchronise immédiatement le catalogue
      return NextResponse.json({ ok: true, id: p.id, stats });
    } catch (e: any) {
      await deletePlaylist(p.id); // pas de playlist vide si la synchronisation échoue
      return NextResponse.json({ error: `Synchronisation impossible : ${e.message ?? "erreur"}` }, { status: 502 });
    }
  } catch (e: any) {
    return NextResponse.json({ error: e.message ?? "Erreur" }, { status: 500 });
  }
}
