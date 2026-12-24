import { NextRequest, NextResponse } from "next/server";
import { getAdminUser } from "@/lib/auth";
import { databaseDiagnostic, getUserById, getClientChannelUrls, setClientChannels, getClientMaxChannels, getClientServerUrl, setClientServerUrl, listUniqueChannels } from "@/lib/db";
import { isKnownServer } from "@/lib/servers";
import { getAllChannels } from "@/lib/catalog";
import { emitRealtimeEvent } from "@/lib/realtime";

export const dynamic = "force-dynamic";

export async function GET(_req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  try {
    if (!(await getAdminUser())) return NextResponse.json({ error: "Admin requis" }, { status: 403 });
    const { id } = await ctx.params;
    const clientId = Number(id);
    if (!Number.isSafeInteger(clientId) || clientId < 1) {
      return NextResponse.json({ error: "Identifiant client invalide." }, { status: 400 });
    }
    const u = await getUserById(clientId);
    if (!u || u.role !== "client") return NextResponse.json({ error: "Client introuvable" }, { status: 404 });
    const all = await listUniqueChannels();
    const allowed = new Set(await getClientChannelUrls(u.id));
    const maxChannels = await getClientMaxChannels(u.id);
    return NextResponse.json(
      {
        maxChannels,
        serverUrl: await getClientServerUrl(u.id),
        channels: all.map((c) => ({ id: c.id, name: c.name, logo: c.logo ?? null, group: c.group ?? null, url: c.url, address: c.address, allowed: (c.fallbackUrls ?? [c.url]).some((u) => allowed.has(u)) })),
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    const diagnostic = databaseDiagnostic(error);
    console.error("Impossible de charger le catalogue du client.", diagnostic.code);
    return NextResponse.json(
      {
        error: diagnostic.message,
        code: diagnostic.code,
      },
      { status: 503, headers: { "Cache-Control": "no-store" } }
    );
  }
}

export async function PUT(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  if (!(await getAdminUser())) return NextResponse.json({ error: "Admin requis" }, { status: 403 });
  const { id } = await ctx.params;
  const u = await getUserById(Number(id));
  if (!u || u.role !== "client") return NextResponse.json({ error: "Client introuvable" }, { status: 404 });
  const body = await req.json().catch(() => null);
  if (!body || typeof body !== "object" || !Array.isArray(body.urls) || body.urls.some((url: unknown) => typeof url !== "string" || !url.trim())) {
    return NextResponse.json({ error: "Liste de chaînes invalide." }, { status: 400 });
  }
  // Absent : on ne change rien (application TV). null : choix automatique.
  if (body.serverUrl !== undefined && body.serverUrl !== null && !isKnownServer(body.serverUrl)) {
    return NextResponse.json({ error: "Adresse de serveur inconnue." }, { status: 400 });
  }
  const urls = [...new Set<string>(body.urls.map((url: string) => url.trim()))];

  const maxChannels = await getClientMaxChannels(u.id);
  if (urls.length > maxChannels) {
    return NextResponse.json(
      { error: `Quota dépassé : cet abonnement est limité à ${maxChannels} chaînes maximum.` },
      { status: 400 }
    );
  }

  const catalogUrls = new Set((await getAllChannels()).map((c) => c.url));
  if (urls.some((url) => !catalogUrls.has(url))) {
    return NextResponse.json({ error: "La sélection contient une chaîne qui n'est plus disponible." }, { status: 400 });
  }
  await setClientChannels(u.id, urls);
  if (body.serverUrl !== undefined) await setClientServerUrl(u.id, body.serverUrl);

  // Diffusion de l'événement Temps Réel SSE au client concerné et à l'admin
  emitRealtimeEvent({ type: "channel_update", userId: u.id });
  emitRealtimeEvent({ type: "client_list_update" });

  return NextResponse.json({ ok: true, count: urls.length });
}
