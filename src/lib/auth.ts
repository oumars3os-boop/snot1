import { SignJWT, jwtVerify } from "jose";
import bcrypt from "bcryptjs";
import { cookies, headers } from "next/headers";
import { getUserById, isSessionRevoked, type UserRow } from "./db";

export const COOKIE_NAME = "snot_token";

function secret(): Uint8Array {
  return new TextEncoder().encode(process.env.AUTH_SECRET ?? "dev-secret-change-me");
}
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
    const user: UserRow | null = await getUserById(id);
    if (!user) return null;
    if (await isSessionRevoked(jti)) return null; // vérifié en base à chaque requête
    return { id: user.id, phone: user.phone, role: user.role, jti };
  } catch {
    return null;
  }
}
export async function getAdminUser(): Promise<AuthedUser | null> {
  const u = await getCurrentUser();
  return u && u.role === "admin" ? u : null;
}
export async function setSessionCookie(token: string): Promise<void> {
  const store = await cookies();
  const h = await headers();
  const proto = (h.get("x-forwarded-proto") ?? "").split(",")[0].trim();
  // secure seulement si la requête est réellement en HTTPS : sinon le navigateur rejette le cookie et la connexion échoue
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
