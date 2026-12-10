import { NextRequest, NextResponse } from "next/server";
import { GET as getChannels, PUT as putChannels } from "@/app/api/clients/[id]/channels/route";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  return getChannels(req, ctx);
}

export async function PUT(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  return putChannels(req, ctx);
}
