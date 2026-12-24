import { NextResponse } from "next/server";
import { getAdminUser } from "@/lib/auth";
import { listUniqueChannels } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function GET() {
  if (!(await getAdminUser())) return NextResponse.json({ error: "Admin requis" }, { status: 403 });
  const channels = await listUniqueChannels();
  return NextResponse.json(
    { channels: channels.map(({ id, name, logo, group, url }) => ({ id, name, logo: logo ?? null, group: group ?? null, url })) },
    { headers: { "Cache-Control": "no-store" } }
  );
}
