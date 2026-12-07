import { NextRequest, NextResponse } from "next/server";
import { countUsers, createUser, getUserByPhone } from "@/lib/db";
import { hashPassword, signSessionToken, setSessionCookie, getAdminUser, isHttps } from "@/lib/auth";
import { openSession } from "@/lib/session";
import { normalizePhone, isValidPhone } from "@/lib/phone";
import { parseDevice } from "@/lib/device";
import { getHostMode, readHostEnv } from "@/lib/hosts";

// Création de compte admin : premier compte (bootstrap), admin connecté, ou via Clé Secrète Développeur (DEV_SECRET / AUTH_SECRET).
export async function POST(req: NextRequest) {
  try {
    if (getHostMode(req.headers.get("x-forwarded-host") ?? req.headers.get("host"), readHostEnv()) === "client") {
      return NextResponse.json({ error: "Création de compte indisponible sur l'URL client." }, { status: 403 });
    }
    const body = await req.json();
    const phone = normalizePhone(String(body.phone ?? ""));
    const password = String(body.password ?? "");
    const devSecret = String(body.devSecret ?? "").trim();

    if (!isValidPhone(phone)) return NextResponse.json({ error: "Numéro invalide" }, { status: 400 });
    if (password.length < 6) return NextResponse.json({ error: "Mot de passe trop court (6 min)" }, { status: 400 });

    const totalUsers = await countUsers();
    const currentAdmin = await getAdminUser();
    const expectedDevSecret = (process.env.DEV_SECRET || process.env.AUTH_SECRET || "").trim();

    const isDevAuthorized =
      Boolean(devSecret) && Boolean(expectedDevSecret) && devSecret === expectedDevSecret;

    // Inscription fermée si des utilisateurs existent déjà, SAUF si autorisé par clé secrète développeur ou un admin connecté
    if (totalUsers > 0 && !currentAdmin && !isDevAuthorized) {
      return NextResponse.json(
        { error: "Inscription restreinte : fournissez la clé secrète développeur ou connectez-vous avec un compte admin." },
        { status: 403 }
      );
    }

    if (await getUserByPhone(phone)) return NextResponse.json({ error: "Numéro déjà utilisé" }, { status: 409 });

    const user = await createUser(phone, await hashPassword(password), "admin");
    const jti = await openSession(user.id, parseDevice(req.headers.get("user-agent")), req.headers.get("x-forwarded-for")?.split(",")[0].trim() ?? null);
    await setSessionCookie(await signSessionToken(user, jti), isHttps(req));
    return NextResponse.json({ ok: true, role: "admin" });
  } catch (e: any) {
    return NextResponse.json({ error: e.message ?? "Erreur" }, { status: 500 });
  }
}
