import { NextRequest, NextResponse } from "next/server";
import { getAdminUser } from "@/lib/auth";
import { proposeFolders } from "@/lib/aiOrganizer";
import { isKnownServer } from "@/lib/servers";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

// Propose des dossiers sans rien enregistrer : l'administrateur valide ensuite.
export async function POST(req: NextRequest) {
  if (!(await getAdminUser())) return NextResponse.json({ error: "Admin requis" }, { status: 403 });
  const body = await req.json().catch(() => ({}));
  const instruction = String(body.instruction ?? "").trim().slice(0, 500);
  if (!instruction) return NextResponse.json({ error: "Écrivez votre demande." }, { status: 400 });
  try {
    const folders = await proposeFolders(instruction, isKnownServer(body.address) ? body.address : null);
    return NextResponse.json({ folders });
  } catch (error) {
    console.error("Assistant IA :", error);
    return NextResponse.json({ error: error instanceof Error ? error.message : "Erreur de l'assistant." }, { status: 502 });
  }
}
