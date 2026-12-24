import { NextRequest, NextResponse } from "next/server";
import { getActiveAppTokenUser, createSession } from "@/lib/db";
import { signSessionToken, setSessionCookie, isHttps } from "@/lib/auth";
import { createHash } from "crypto";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}));
    const rawToken = String(body.token ?? "").trim();
    if (!rawToken) {
      return NextResponse.json({ error: "Jeton manquant" }, { status: 400 });
    }

    const tokenHash = createHash("sha256").update(rawToken).digest("hex");
    // Contrôle du jeton et de l'abonnement avec les mêmes règles que l'API native
    // (l'ancienne comparaison SQL de dates ISO acceptait un jeton expiré le jour même).
    const user = await getActiveAppTokenUser(tokenHash);
    if (!user) {
      return NextResponse.json({ error: "Jeton invalide ou expiré" }, { status: 401 });
    }

    const jti = `native_${crypto.randomUUID()}`;
    await createSession(jti, user.id, "Application Android (session restaurée)", null);
    const jwtToken = await signSessionToken({ id: user.id, role: user.role }, jti);
    await setSessionCookie(jwtToken, isHttps(req));

    return NextResponse.json({ ok: true, role: user.role });
  } catch (e: any) {
    return NextResponse.json({ error: e.message ?? "Erreur de synchronisation" }, { status: 500 });
  }
}
