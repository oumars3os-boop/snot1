import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { isVodEnabledForClient } from "@/lib/db";
import { pageMovies } from "@/lib/catalog";
import { readParams } from "@/lib/params";

export async function GET(req: NextRequest) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Non authentifié" }, { status: 401 });
  if (user.role === "client" && !(await isVodEnabledForClient(user.id))) {
    return NextResponse.json({ error: "Cette option n'est pas disponible sur votre compte." }, { status: 403 });
  }
  try {
    const r = await pageMovies(readParams(Object.fromEntries(req.nextUrl.searchParams)));
    return NextResponse.json({ movies: r.items, total: r.total, page: r.page, pages: r.pages });
  } catch (e: any) {
    return NextResponse.json({ error: e.message ?? "Erreur base de données" }, { status: 500 });
  }
}
