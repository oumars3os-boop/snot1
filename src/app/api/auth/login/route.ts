import { NextRequest, NextResponse } from "next/server";
import { getUserByPhone, getUserByMac, q, ensureDb } from "@/lib/db";
import { verifyPassword, signSessionToken, setSessionCookie, sessionCookieOptions, isHttps } from "@/lib/auth";
import { openSession } from "@/lib/session";
import { normalizePhone } from "@/lib/phone";
import { parseDevice } from "@/lib/device";
import { getHostMode, readHostEnv, roleAllowedOnHost } from "@/lib/hosts";
import { COOKIE_NAME } from "@/lib/constants";
import { createHash } from "crypto";

export async function POST(req: NextRequest) {
  const isFormSubmission = req.headers.get("content-type")?.split(";")[0].trim() === "application/x-www-form-urlencoded";
  const fail = (error: string, status: number, reason = "invalid_credentials") =>
    isFormSubmission
      ? NextResponse.redirect(new URL(`/login?reason=${reason}`, req.url), 303)
      : NextResponse.json({ error }, { status });

  try {
    const body = isFormSubmission
      ? Object.fromEntries(await req.formData())
      : await req.json().catch(() => ({}));
    const identifier = String(body.mac ?? body.phone ?? body.username ?? "").trim();
    const password = String(body.password ?? "");
    if (!identifier || !password) return fail("Adresse MAC (ou téléphone) et mot de passe requis.", 400);

    let user = await getUserByMac(identifier);
    if (!user) {
      const phone = normalizePhone(identifier);
      if (phone) user = await getUserByPhone(phone);
    }
    if (!user || !(await verifyPassword(password, user.password_hash))) {
      return fail("Identifiants incorrects.", 401);
    }

    // Vérification de l'expiration (abonnement classique ou test 24h)
    if (user.role === "client" && user.expires_at) {
      if (new Date(user.expires_at).getTime() < Date.now()) {
        const createdTime = new Date(user.created_at).getTime();
        const expiresTime = new Date(user.expires_at).getTime();
        const diffHours = (expiresTime - createdTime) / (3600 * 1000);
        const isTest = diffHours > 0 && diffHours <= 30;
        const msg = isTest ? "Votre abonnement de test a expiré." : "Votre abonnement a expiré. Veuillez contacter l'administrateur pour le prolonger.";
        return fail(msg, 403, "expired");
      }
    }

    const mode = getHostMode(req.headers.get("x-forwarded-host") ?? req.headers.get("host"), readHostEnv());
    if (!roleAllowedOnHost(mode, user.role)) {
      return fail(
        mode === "admin" ? "Ce compte est un compte client : utilisez l'URL client." : "Ce compte est un compte administrateur : utilisez l'URL administrateur.",
        403,
        "wrong_host"
      );
    }
    const jti = await openSession(user.id, parseDevice(req.headers.get("user-agent")), req.headers.get("x-forwarded-for")?.split(",")[0].trim() ?? null);
    const sessionToken = await signSessionToken(user, jti);

    await ensureDb();
    const rawToken = `snot_native_${crypto.randomUUID().replace(/-/g, "")}`;
    const tokenHash = createHash("sha256").update(rawToken).digest("hex");
    const expiresAt = new Date(Date.now() + 30 * 24 * 3600 * 1000).toISOString();
    await q(`INSERT INTO app_tokens (user_id, device_id, device_name, token_hash, expires_at) VALUES (?, ?, ?, ?, ?)`, [user.id, "universal-client", "Universal Device", tokenHash, expiresAt]);

    if (isFormSubmission) {
      const target = user.role === "admin" ? "/playlists" : "/live";
      const response = NextResponse.redirect(new URL(target, req.url), 303);
      response.cookies.set(COOKIE_NAME, sessionToken, sessionCookieOptions(isHttps(req)));
      return response;
    }

    await setSessionCookie(sessionToken, isHttps(req));
    return NextResponse.json({ ok: true, role: user.role, token: rawToken });
  } catch (e: any) {
    console.error("login:", e);
    if (isFormSubmission) return NextResponse.redirect(new URL("/login?reason=server_error", req.url), 303);
    return NextResponse.json({ error: e.message ?? "Erreur de connexion" }, { status: 500 });
  }
}
