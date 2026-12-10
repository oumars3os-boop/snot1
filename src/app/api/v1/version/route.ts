import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

const BUILD_VERSION = process.env.BUILD_ID || process.env.VERCEL_GIT_COMMIT_SHA || `v1-${Date.now()}`;

export async function GET() {
  return NextResponse.json({
    apiVersion: "v1",
    buildVersion: BUILD_VERSION,
    status: "online",
  });
}
