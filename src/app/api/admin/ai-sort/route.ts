import { NextRequest, NextResponse } from "next/server";
import { getAdminUser } from "@/lib/auth";
import { categorizeAndCreateFrenchGroup } from "@/lib/mistralAi";

export const maxDuration = 300;

export async function POST() {
  const admin = await getAdminUser();
  if (!admin) return NextResponse.json({ error: "Admin requis" }, { status: 403 });
  try {
    const result = await categorizeAndCreateFrenchGroup(admin.id);
    return NextResponse.json({ ok: true, ...result });
  } catch (e: any) {
    return NextResponse.json({ error: e.message ?? "Erreur lors du tri IA Mistral" }, { status: 500 });
  }
}
