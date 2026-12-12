import { NextRequest, NextResponse } from "next/server";
import { authenticateAppRequest, appUnauthorized } from "@/lib/app-api";
import { isVodEnabledForClient } from "@/lib/db";
import { pageSeries } from "@/lib/catalog";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const user = await authenticateAppRequest(req);
  if (!user) return appUnauthorized();
  if (user.role === "client" && !(await isVodEnabledForClient(user.id))) {
    return NextResponse.json({ error: "Cette option n'est pas disponible sur votre compte." }, { status: 403 });
  }
  try {
    const params = req.nextUrl.searchParams;
    const result = await pageSeries({
      q: params.get("q") ?? "",
      group: params.get("group") ?? "",
      page: Number(params.get("page") || 1),
      limit: Math.min(Math.max(Number(params.get("limit") || 500), 1), 500),
    });
    return NextResponse.json({ series: result.items, total: result.total, page: result.page, pages: result.pages });
  } catch (error) {
    console.error("Impossible de charger les séries natives.", error);
    return NextResponse.json({ error: "Impossible de charger les séries." }, { status: 503 });
  }
}
