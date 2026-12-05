import { NextRequest, NextResponse } from "next/server";
import { getUserByPhone } from "@/lib/db";
import { verifyPassword, signSessionToken, setSessionCookie } from "@/lib/auth";
import { openSession } from "@/lib/session";
import { normalizePhone } from "@/lib/phone";
import { parseDevice } from "@/lib/device";

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const phone = normalizePhone(String(body.phone ?? ""));
    const password = String(body.password ?? "");
    const user = await getUserByPhone(phone);
    if (!user || !(await verifyPassword(password, user.password_hash))) {
      return NextResponse.json({ error: "Identifiants incorrects" }, { status: 401 });
    }
    const jti = await openSession(user.id, parseDevice(req.headers.get("user-agent")), req.headers.get("x-forwarded-for")?.split(",")[0] ?? null);
    await setSessionCookie(await signSessionToken(user, jti)); // une seule session active par compte
    return NextResponse.json({ ok: true, role: user.role });
  } catch (e: any) {
    return NextResponse.json({ error: e.message ?? "Erreur" }, { status: 500 });
  }
}
