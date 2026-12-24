import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { getClientServerUrl } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function GET() {
  const user = await getCurrentUser();
  if (!user || user.role !== "client") return NextResponse.json({ error: "Client requis" }, { status: 401 });
  return NextResponse.json({ serverUrl: await getClientServerUrl(user.id) }, { headers: { "Cache-Control": "no-store" } });
}
