import { NextRequest, NextResponse } from "next/server";
import { q, ensureDb, createSession } from "@/lib/db";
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
    await ensureDb();

    const rows = await q(
      `SELECT t.user_id, u.role, u.expires_at FROM app_tokens t JOIN users u ON u.id = t.user_id
       WHERE t.token_hash = ? AND t.revoked_at IS NULL AND t.expires_at > CURRENT_TIMESTAMP`,
      [tokenHash]
    );

    if (rows.length === 0) {
      return NextResponse.json({ error: "Jeton invalide ou expiré" }, { status: 401 });
    }

    const row = rows[0];
    // Le cookie JWT ne suffit pas : getCurrentUser vérifie aussi que son JTI
    // existe dans `sessions` et qu'il n'a pas été révoqué.
    if (row.role === "client" && row.expires_at) {
      const expiry = new Date(String(row.expires_at)).getTime();
      if (!Number.isFinite(expiry) || expiry <= Date.now()) {
        return NextResponse.json({ error: "Abonnement expiré." }, { status: 403 });
      }
    }
    const jti = `native_${crypto.randomUUID()}`;
    await createSession(jti, Number(row.user_id), "Application Android (session restaurée)", null);
    const jwtToken = await signSessionToken({ id: Number(row.user_id), role: row.role }, jti);
    await setSessionCookie(jwtToken, isHttps(req));

    return NextResponse.json({ ok: true, role: row.role });
  } catch (e: any) {
    return NextResponse.json({ error: e.message ?? "Erreur de synchronisation" }, { status: 500 });
  }
}
