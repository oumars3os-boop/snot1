import { NextRequest, NextResponse } from "next/server";
import { getUserByPhone } from "@/lib/db";
import { verifyPassword, signSessionToken, setSessionCookie } from "@/lib/auth";
import { openSession } from "@/lib/session";
import { normalizePhone } from "@/lib/phone";
import { parseDevice } from "@/lib/device";
import { getHostMode, readHostEnv, roleAllowedOnHost } from "@/lib/hosts";

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const phone = normalizePhone(String(body.phone ?? ""));
    const password = String(body.password ?? "");
    const user = await getUserByPhone(phone);
    if (!user || !(await verifyPassword(password, user.password_hash))) {
      return NextResponse.json({ error: "Identifiants incorrects" }, { status: 401 });
    }
    const env = readHostEnv();
    const split = env.adminHosts.length > 0 || env.clientHosts.length > 0 || Boolean(env.adminSubdomain || env.clientSubdomain);
    const mode = split ? getHostMode(req.headers.get("x-forwarded-host") ?? req.headers.get("host"), env) : "any";
    if (!roleAllowedOnHost(mode, user.role)) {
      return NextResponse.json(
        { error: mode === "admin" ? "Ce compte n'est pas un compte administrateur. Utilisez l'URL client." : "Ce compte est un compte administrateur. Utilisez l'URL administrateur." },
        { status: 403 }
      );
    }
    const jti = await openSession(user.id, parseDevice(req.headers.get("user-agent")), req.headers.get("x-forwarded-for")?.split(",")[0] ?? null);
    await setSessionCookie(await signSessionToken(user, jti)); // une seule session active par compte
    return NextResponse.json({ ok: true, role: user.role });
  } catch (e: any) {
    return NextResponse.json({ error: e.message ?? "Erreur" }, { status: 500 });
  }
}
