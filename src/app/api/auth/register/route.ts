import { NextRequest, NextResponse } from "next/server";
import { countUsers, createUser, getUserByPhone } from "@/lib/db";
import { hashPassword, signSessionToken, setSessionCookie, sessionCookieOptions, getAdminUser, isHttps } from "@/lib/auth";
import { openSession } from "@/lib/session";
import { normalizePhone, isValidPhone } from "@/lib/phone";
import { parseDevice } from "@/lib/device";
import { getHostMode, readHostEnv } from "@/lib/hosts";
import { COOKIE_NAME } from "@/lib/constants";
import { redirectRelative } from "@/lib/redirect-relative";
import { createHash, timingSafeEqual } from "crypto";

// Création de compte admin : premier compte (bootstrap), admin connecté, ou via Clé Secrète Développeur (DEV_SECRET uniquement, jamais la clé des sessions).
export async function POST(req: NextRequest) {
  const isFormSubmission = req.headers.get("content-type")?.split(";")[0].trim() === "application/x-www-form-urlencoded";
  const fail = (error: string, status: number, reason: string) =>
    isFormSubmission
      ? redirectRelative(`/login?reason=${reason}`)
      : NextResponse.json({ error }, { status });

  try {
    if (getHostMode(req.headers.get("x-forwarded-host") ?? req.headers.get("host"), readHostEnv()) === "client") {
      return fail("Création de compte indisponible sur l'URL client.", 403, "wrong_host");
    }
    const body = isFormSubmission
      ? Object.fromEntries(await req.formData())
      : await req.json();
    const phone = normalizePhone(String(body.phone ?? body.username ?? ""));
    const password = String(body.password ?? "");
    const devSecret = String(body.devSecret ?? "").trim();

    if (!isValidPhone(phone)) return fail("Numéro invalide", 400, "invalid_phone");
    if (password.length < 6) return fail("Mot de passe trop court (6 min)", 400, "weak_password");

    const totalUsers = await countUsers();
    const currentAdmin = await getAdminUser();
    const expectedDevSecret = (process.env.DEV_SECRET || "").trim();

    const isDevAuthorized =
      Boolean(devSecret) && Boolean(expectedDevSecret) &&
      timingSafeEqual(
        createHash("sha256").update(devSecret).digest(),
        createHash("sha256").update(expectedDevSecret).digest()
      );

    // Inscription fermée si des utilisateurs existent déjà, SAUF si autorisé par clé secrète développeur ou un admin connecté
    if (totalUsers > 0 && !currentAdmin && !isDevAuthorized) {
      return fail("Inscription restreinte : fournissez la clé secrète développeur ou connectez-vous avec un compte admin.", 403, "registration_closed");
    }

    if (await getUserByPhone(phone)) return fail("Numéro déjà utilisé", 409, "phone_used");

    const user = await createUser(phone, await hashPassword(password), "admin");
    const jti = await openSession(user.id, parseDevice(req.headers.get("user-agent")), req.headers.get("x-forwarded-for")?.split(",")[0].trim() ?? null);
    const token = await signSessionToken(user, jti);
    if (isFormSubmission) {
      const response = redirectRelative("/playlists");
      response.cookies.set(COOKIE_NAME, token, sessionCookieOptions(isHttps(req)));
      return response;
    }

    await setSessionCookie(token, isHttps(req));
    return NextResponse.json({ ok: true, role: "admin" });
  } catch (e: any) {
    console.error("register:", e);
    if (isFormSubmission) return redirectRelative("/login?reason=server_error");
    return NextResponse.json({ error: e.message ?? "Erreur" }, { status: 500 });
  }
}
