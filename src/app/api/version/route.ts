import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

// Identifiant de version du build (généré au démarrage de l'application)
const BUILD_VERSION = process.env.BUILD_ID || process.env.RAILWAY_GIT_COMMIT_SHA || process.env.VERCEL_GIT_COMMIT_SHA || `build-${Date.now()}`;

export async function GET() {
  return NextResponse.json(
    { version: BUILD_VERSION, timestamp: new Date().toISOString() },
    {
      headers: {
        "Cache-Control": "no-store, no-cache, must-revalidate, proxy-revalidate",
        "Pragma": "no-cache",
        "Expires": "0",
      },
    }
  );
}
