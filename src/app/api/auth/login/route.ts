import { NextRequest, NextResponse } from "next/server";
import { getUserByPhone, getUserByMac, q, ensureDb } from "@/lib/db";
import { verifyPassword, signSessionToken, setSessionCookie, isHttps } from "@/lib/auth";
import { openSession } from "@/lib/session";
import { normalizePhone } from "@/lib/phone";
import { parseDevice } from "@/lib/device";
import { getHostMode, readHostEnv, roleAllowedOnHost } from "@/lib/hosts";
import { createHash } from "crypto";

export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}));
    const identifier = String(body.mac ?? body.phone ?? "").trim();
    const password = String(body.password ?? "");
    if (!identifier || !password) return NextResponse.json({ error: "Adresse MAC (ou téléphone) et mot de passe requis." }, { status: 400 });

    let user = await getUserByMac(identifier);
    if (!user) {
      const phone = normalizePhone(identifier);
      if (phone) user = await getUserByPhone(phone);
    }
    if (!user || !(await verifyPassword(password, user.password_hash))) {
      return NextResponse.json({ error: "Identifiants incorrects." }, { status: 401 });
    }

    // Vérification de l'expiration (abonnement classique ou test 24h)
    if (user.role === "client" && user.expires_at) {
      if (new Date(user.expires_at).getTime() < Date.now()) {
        const createdTime = new Date(user.created_at).getTime();
        const expiresTime = new Date(user.expires_at).getTime();
        const diffHours = (expiresTime - createdTime) / (3600 * 1000);
        const isTest = diffHours > 0 && diffHours <= 30;
        const msg = isTest ? "Votre abonnement de test a expiré." : "Votre abonnement a expiré. Veuillez contacter l'administrateur pour le prolonger.";
        return NextResponse.json({ error: msg }, { status: 403 });
      }
    }

    const mode = getHostMode(req.headers.get("x-forwarded-host") ?? req.headers.get("host"), readHostEnv());
    if (!roleAllowedOnHost(mode, user.role)) {
      return NextResponse.json(
        { error: mode === "admin" ? "Ce compte est un compte client : utilisez l'URL client." : "Ce compte est un compte administrateur : utilisez l'URL administrateur." },
        { status: 403 }
      );
    }
    const jti = await openSession(user.id, parseDevice(req.headers.get("user-agent")), req.headers.get("x-forwarded-for")?.split(",")[0].trim() ?? null);
    await setSessionCookie(await signSessionToken(user, jti), isHttps(req));

    await ensureDb();
    const rawToken = `snot_native_${crypto.randomUUID().replace(/-/g, "")}`;
    const tokenHash = createHash("sha256").update(rawToken).digest("hex");
    const expiresAt = new Date(Date.now() + 30 * 24 * 3600 * 1000).toISOString();
    await q(`INSERT INTO app_tokens (user_id, device_id, device_name, token_hash, expires_at) VALUES (?, ?, ?, ?, ?)`, [user.id, "universal-client", "Universal Device", tokenHash, expiresAt]);

    return NextResponse.json({ ok: true, role: user.role, token: rawToken });
  } catch (e: any) {
    console.error("login:", e);
    return NextResponse.json({ error: e.message ?? "Erreur de connexion" }, { status: 500 });
  }
}
