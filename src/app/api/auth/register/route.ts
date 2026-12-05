import { NextRequest, NextResponse } from "next/server";
import { countUsers, createUser, getUserByPhone } from "@/lib/db";
import { hashPassword, signSessionToken, setSessionCookie } from "@/lib/auth";
import { openSession } from "@/lib/session";
import { normalizePhone, isValidPhone } from "@/lib/phone";
import { parseDevice } from "@/lib/device";

// Le tout premier compte créé devient administrateur (bootstrap).
export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const phone = normalizePhone(String(body.phone ?? ""));
    const password = String(body.password ?? "");
    if (!isValidPhone(phone)) return NextResponse.json({ error: "Numéro invalide" }, { status: 400 });
    if (password.length < 6) return NextResponse.json({ error: "Mot de passe trop court (6 min)" }, { status: 400 });
    if ((await countUsers()) > 0) return NextResponse.json({ error: "Inscription fermée : compte admin existant" }, { status: 403 });
    if (await getUserByPhone(phone)) return NextResponse.json({ error: "Numéro déjà utilisé" }, { status: 409 });
    const user = await createUser(phone, await hashPassword(password), "admin");
    const jti = await openSession(user.id, parseDevice(req.headers.get("user-agent")), req.headers.get("x-forwarded-for")?.split(",")[0] ?? null);
    await setSessionCookie(await signSessionToken(user, jti));
    return NextResponse.json({ ok: true, role: "admin" });
  } catch (e: any) {
    return NextResponse.json({ error: e.message ?? "Erreur" }, { status: 500 });
  }
}
