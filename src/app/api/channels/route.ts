import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { getChannelsForUser } from "@/lib/catalog";

// Admin : toutes les chaînes. Client : uniquement sa sélection (curation par URL de flux).
export async function GET() {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Non authentifié" }, { status: 401 });
  return NextResponse.json({ channels: await getChannelsForUser(user) });
}
