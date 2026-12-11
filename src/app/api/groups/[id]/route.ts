import { NextRequest, NextResponse } from "next/server";
import { getAdminUser } from "@/lib/auth";
import { deleteSavedChannelGroup, updateSavedChannelGroup } from "@/lib/db";
import { getAllChannels } from "@/lib/catalog";

export const dynamic = "force-dynamic";

export async function PUT(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  if (!(await getAdminUser())) return NextResponse.json({ error: "Admin requis" }, { status: 403 });
  const id = Number((await params).id);
  if (!Number.isSafeInteger(id) || id < 1) return NextResponse.json({ error: "Identifiant invalide." }, { status: 400 });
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
    if (!(await updateSavedChannelGroup(id, name, urls))) {
      return NextResponse.json({ error: "Programme introuvable." }, { status: 404 });
    }
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("Impossible de modifier le programme.", error);
    return NextResponse.json({ error: "Impossible de modifier le programme." }, { status: 500 });
  }
}

export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  if (!(await getAdminUser())) return NextResponse.json({ error: "Admin requis" }, { status: 403 });
  const id = Number((await params).id);
  if (!Number.isSafeInteger(id) || id < 1) return NextResponse.json({ error: "Identifiant invalide." }, { status: 400 });
  if (!(await deleteSavedChannelGroup(id))) return NextResponse.json({ error: "Programme introuvable." }, { status: 404 });
  return NextResponse.json({ ok: true });
}
