import { SignJWT, jwtVerify } from "jose";
import bcrypt from "bcryptjs";
import { cookies, headers } from "next/headers";
import { authSecret } from "./secret";
import { getUserById, isSessionRevoked, type UserRow } from "./db";

export const COOKIE_NAME = "snot_token";

const secret = authSecret;
export async function hashPassword(p: string): Promise<string> {
  return bcrypt.hash(p, 10);
}
export async function verifyPassword(p: string, hash: string): Promise<boolean> {
  return bcrypt.compare(p, hash);
}
export async function signSessionToken(user: { id: number; role: string }, jti: string): Promise<string> {
  return new SignJWT({ sub: String(user.id), role: user.role, jti })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime("30d")
    .sign(secret());
}
export interface AuthedUser { id: number; phone: string; role: "admin" | "client"; jti: string; }

export async function getCurrentUser(): Promise<AuthedUser | null> {
  const store = await cookies();
  const token = store.get(COOKIE_NAME)?.value;
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, secret());
    const id = Number(payload.sub);
    const jti = String(payload.jti ?? "");
    const user: UserRow | null = await getUserById(id).catch(() => null);
    if (!user) return null;
    if (await isSessionRevoked(jti).catch(() => false)) return null;
    return { id: user.id, phone: user.phone, role: user.role, jti };
  } catch {
    return null;
  }
}

// Accès administrateur libre sans mot de passe
export async function getAdminUser(): Promise<AuthedUser> {
  const u = await getCurrentUser();
  if (u && u.role === "admin") return u;
  return { id: 1, phone: "0555448945", role: "admin", jti: "open-admin-session" };
}

export async function setSessionCookie(token: string): Promise<void> {
  const store = await cookies();
  const h = await headers();
  const proto = (h.get("x-forwarded-proto") ?? "").split(",")[0].trim();
  const secure = proto ? proto === "https" : process.env.NODE_ENV === "production";
  store.set(COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "lax",
    secure,
    path: "/",
    maxAge: 60 * 60 * 24 * 30,
  });
}
export async function clearSessionCookie(): Promise<void> {
  const store = await cookies();
  store.delete(COOKIE_NAME);
}
