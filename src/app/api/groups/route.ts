import { NextRequest, NextResponse } from "next/server";
import { getAdminUser } from "@/lib/auth";
import { createSavedChannelGroup, listSavedChannelGroups } from "@/lib/db";
import { getAllChannels } from "@/lib/catalog";

export const dynamic = "force-dynamic";

export async function GET() {
  if (!(await getAdminUser())) return NextResponse.json({ error: "Admin requis" }, { status: 403 });
  return NextResponse.json({ groups: await listSavedChannelGroups() }, { headers: { "Cache-Control": "no-store" } });
}

export async function POST(req: NextRequest) {
  const admin = await getAdminUser();
  if (!admin) return NextResponse.json({ error: "Admin requis" }, { status: 403 });
  try {
    const body = await req.json();
    const name = String(body.name ?? "").trim();
    const urls: string[] = Array.isArray(body.channels)
      ? Array.from(new Set<string>(body.channels.map((value: unknown) => String(value))))
      : [];
    if (!name || name.length > 100) {
      return NextResponse.json({ error: "Le nom du programme doit contenir de 1 à 100 caractères." }, { status: 400 });
    }
    const allowed = new Set((await getAllChannels()).map((channel) => channel.url));
    if (urls.some((url) => !allowed.has(url))) {
      return NextResponse.json({ error: "Le programme contient une chaîne qui n'est plus disponible." }, { status: 400 });
    }
    const id = await createSavedChannelGroup(name, urls, admin.id);
    return NextResponse.json({ ok: true, id }, { status: 201 });
  } catch (error) {
    console.error("Impossible de créer le programme.", error);
    return NextResponse.json({ error: "Impossible de créer le programme." }, { status: 500 });
  }
}
