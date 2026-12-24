import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { queryChannelsPage } from "@/lib/db";

export const dynamic = "force-dynamic";

// Permet de sauter directement à la n-ième chaîne assignée au client connecté
export async function GET(req: NextRequest) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Non authentifié" }, { status: 401 });

  const numStr = req.nextUrl.searchParams.get("num");
  const num = Number(numStr);
  if (!Number.isSafeInteger(num) || num < 1) {
    return NextResponse.json({ error: "Numéro invalide" }, { status: 400 });
  }

  try {
    const clientId = user.role === "admin" ? null : user.id;
    // Même ordre que la liste affichée à l'écran.
    const { items, total } = await queryChannelsPage({ clientId, limit: 1, offset: num - 1 });
    if (total === 0) return NextResponse.json({ error: "Aucune chaîne disponible" }, { status: 404 });
    if (!items[0]) return NextResponse.json({ error: `Chaîne #${num} introuvable` }, { status: 404 });
    return NextResponse.json({ id: items[0].id, name: items[0].name });
  } catch (e: any) {
    return NextResponse.json({ error: e.message ?? "Erreur base de données" }, { status: 500 });
  }
}
