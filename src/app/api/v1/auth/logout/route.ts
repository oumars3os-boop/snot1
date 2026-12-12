import { createHash } from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { revokeAppToken } from "@/lib/db";

export async function POST(req: NextRequest) {
  const authorization = req.headers.get("authorization") ?? "";
  if (!authorization.startsWith("Bearer ")) {
    return NextResponse.json({ error: "Jeton requis." }, { status: 401 });
  }
  const token = authorization.slice(7).trim();
  if (!token) return NextResponse.json({ error: "Jeton requis." }, { status: 401 });

  const tokenHash = createHash("sha256").update(token).digest("hex");
  await revokeAppToken(tokenHash);
  return NextResponse.json({ ok: true });
}
