import { NextResponse } from "next/server";
import { getCurrentUser, COOKIE_NAME } from "@/lib/auth";
import { cookies } from "next/headers";
import { jwtVerify } from "jose";
import { authSecret } from "@/lib/secret";
import { isSessionRevoked } from "@/lib/db";

export async function GET() {
  const store = await cookies();
  const token = store.get(COOKIE_NAME)?.value;
  const user = await getCurrentUser();

  if (!user) {
    if (token) {
      try {
        const { payload } = await jwtVerify(token, authSecret());
        const jti = String(payload.jti ?? "");
        if (jti && (await isSessionRevoked(jti))) {
          return NextResponse.json(
            { user: null, revoked: true, error: "Votre compte a été connecté sur un autre appareil. Vous avez été déconnecté." },
            { status: 401 }
          );
        }
      } catch {
        // Jeton invalide ou expiré
      }
    }
    return NextResponse.json({ user: null }, { status: 401 });
  }

  return NextResponse.json({ user: { id: user.id, phone: user.phone, role: user.role } });
}
