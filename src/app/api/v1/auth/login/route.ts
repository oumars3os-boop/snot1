import { NextRequest, NextResponse } from "next/server";
import { getUserByMac, getUserByPhone, issueAppToken } from "@/lib/db";
import { verifyPassword, hashPassword } from "@/lib/auth";
import { createHash } from "crypto";
import { normalizePhone } from "@/lib/phone";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}));
    const identifier = String(body.mac ?? body.phone ?? "").trim();
    const password = String(body.password ?? "");
    const deviceId = String(body.deviceId ?? "native-app").trim();
    const deviceName = String(body.deviceName ?? "App Native").trim();

    if (!identifier || !password) {
      return NextResponse.json({ error: "Identifiant et mot de passe requis." }, { status: 400 });
    }

    let user = await getUserByMac(identifier);
    if (!user) user = await getUserByPhone(normalizePhone(identifier));

    if (!user || !(await verifyPassword(password, user.password_hash))) {
      return NextResponse.json({ error: "Identifiants incorrects." }, { status: 401 });
    }

    if (user.role === "client" && user.expires_at) {
      const expiry = new Date(user.expires_at).getTime();
      if (!Number.isFinite(expiry) || expiry <= Date.now()) {
        return NextResponse.json({ error: "Abonnement expiré." }, { status: 403 });
      }
    }

    const rawToken = `snot_app_token_${crypto.randomUUID().replace(/-/g, "")}`;
    const tokenHash = createHash("sha256").update(rawToken).digest("hex");
    const expiresAt = new Date(Date.now() + 30 * 24 * 3600 * 1000).toISOString();

    await issueAppToken(tokenHash, user.id, user.role, user.password_hash, deviceId, deviceName, expiresAt);

    return NextResponse.json({
      ok: true,
      role: user.role,
      token: rawToken,
      expiresAt,
    });
  } catch (e: any) {
    return NextResponse.json({ error: e.message ?? "Erreur de connexion" }, { status: 500 });
  }
}
