import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { q, ensureDb } from "@/lib/db";

export const dynamic = "force-dynamic";

// Permet de sauter directement à la n-ième chaîne assignée au client connecté
export async function GET(req: NextRequest) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Non authentifié" }, { status: 401 });

  const numStr = req.nextUrl.searchParams.get("num");
  const num = Number(numStr);
  if (!Number.isFinite(num) || num < 1) {
    return NextResponse.json({ error: "Numéro invalide" }, { status: 400 });
  }

  try {
    await ensureDb();
    const idx = num - 1;
    const cid = user.role === "admin" ? null : user.id;

    let restriction = "";
    const args: any[] = [];
    if (cid) {
      const countRes = await q(`SELECT COUNT(*) AS n FROM client_channels WHERE client_id = ?`, [cid]);
      const n = Number(countRes[0]?.n ?? 0);
      if (n === 0) {
        return NextResponse.json({ error: "Aucune chaîne disponible" }, { status: 404 });
      }
      restriction = ` AND pc.url IN (SELECT channel_url FROM client_channels WHERE client_id = ?)`;
      args.push(cid);
    }

    const rows = await q(
      `SELECT pc.playlist_id, pc.idx, pc.name FROM playlist_channels pc JOIN playlists p ON p.id = pc.playlist_id
       WHERE p.active = 1${restriction} ORDER BY pc.playlist_id, pc.idx LIMIT 1 OFFSET ?`,
      [...args, idx]
    );

    if (rows.length === 0) {
      return NextResponse.json({ error: `Chaîne #${num} introuvable` }, { status: 404 });
    }

    const x = rows[0];
    const id = `${x.playlist_id}::${x.idx}`;
    return NextResponse.json({ id, name: x.name });
  } catch (e: any) {
    return NextResponse.json({ error: e.message ?? "Erreur base de données" }, { status: 500 });
  }
}
