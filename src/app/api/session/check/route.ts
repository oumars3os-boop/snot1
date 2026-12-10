import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";

export const dynamic = "force-dynamic";

export async function GET(_req: NextRequest) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ active: false, error: "Session expirée ou connectée sur un autre appareil" }, { status: 401 });
  }
  return NextResponse.json({ active: true, role: user.role });
}
