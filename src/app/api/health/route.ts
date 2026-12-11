import { NextResponse } from "next/server";
import { databaseDiagnostic, ensureDb } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    await ensureDb();
    return NextResponse.json({
      status: "healthy",
      database: "connected",
      timestamp: new Date().toISOString(),
      uptime: process.uptime(),
    });
  } catch (error) {
    const diagnostic = databaseDiagnostic(error);
    console.error("Vérification de santé de la base de données échouée.", diagnostic.code);
    return NextResponse.json(
      {
        status: "unhealthy",
        database: "disconnected",
        error: diagnostic.code,
        timestamp: new Date().toISOString(),
      },
      { status: 503 }
    );
  }
}
