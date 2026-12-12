import { NextRequest, NextResponse } from "next/server";
import { getClientFavoriteIds, queryChannelsPage } from "@/lib/db";
import { authenticateAppRequest, appUnauthorized } from "@/lib/app-api";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const user = await authenticateAppRequest(req);
  if (!user) return appUnauthorized();

  const clientId = user.role === "admin" ? null : user.id;
  const result = await queryChannelsPage({ clientId, limit: 20000, offset: 0 });
  const ids = user.role === "client" ? await getClientFavoriteIds(user.id) : [];
  return NextResponse.json({ total: result.total, channels: result.items, ids });
}
