import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { pageChannels } from "@/lib/catalog";
import { readParams } from "@/lib/params";

// Admin : toutes les chaînes. Client : uniquement sa sélection. Paginé (?q=&group=&page=). Ne renvoie jamais l'URL du fournisseur.
export async function GET(req: NextRequest) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Non authentifié" }, { status: 401 });
  try {
    const r = await pageChannels(user, readParams(Object.fromEntries(req.nextUrl.searchParams)));
    return NextResponse.json({ channels: r.items, total: r.total, page: r.page, pages: r.pages });
  } catch (e: any) {
    return NextResponse.json({ error: e.message ?? "Erreur base de données" }, { status: 500 });
  }
}
