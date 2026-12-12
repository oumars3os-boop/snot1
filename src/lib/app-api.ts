import { createHash } from "crypto";
import type { NextRequest } from "next/server";
import { getActiveAppTokenUser } from "@/lib/db";

export async function authenticateAppRequest(req: NextRequest) {
  const authorization = req.headers.get("authorization") ?? "";
  if (!authorization.startsWith("Bearer ")) return null;
  const token = authorization.slice(7).trim();
  if (!token) return null;

  const tokenHash = createHash("sha256").update(token).digest("hex");
  const user = await getActiveAppTokenUser(tokenHash);
  return user ? { ...user, tokenHash } : null;
}

export function appUnauthorized() {
  return Response.json({ error: "Accès non autorisé : jeton absent ou expiré." }, { status: 401 });
}
