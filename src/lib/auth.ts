import { SignJWT, jwtVerify } from "jose";
import bcrypt from "bcryptjs";
import { cache } from "react";
import { cookies } from "next/headers";
import { authSecret } from "./secret";
import { getActiveSessionUser } from "./db";

import { createHash } from "crypto";
import { COOKIE_NAME } from "./constants";
export { COOKIE_NAME };

/** Anonymise une adresse IP en la hachant avec du sel (SHA-256) pour respecter le RGPD */
export function anonymizeIp(ip: string | null | undefined): string {
  if (!ip) return "0.0.0.0";
  return createHash("sha256").update(`${ip}-snot-salt-secure`).digest("hex").substring(0, 16);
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
    .setExpirationTime("7d")
    .sign(authSecret());
}
export interface AuthedUser { id: number; phone: string; role: "admin" | "client"; jti: string; expiresAt: string | null; }

// Mis en cache pour la durée d'une requête : une seule vérification en base même si plusieurs composants l'appellent.
export const getCurrentUser = cache(async (): Promise<AuthedUser | null> => {
  const store = await cookies();
  const token = store.get(COOKIE_NAME)?.value;
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, authSecret());
    const id = Number(payload.sub);
    const jti = String(payload.jti ?? "");
    if (!id || !jti) return null;
    const user = await getActiveSessionUser(jti, id); // session connue ET non révoquée (1 seule requête)
    if (!user) return null;
    if (user.role === "client" && user.expires_at) {
      const expiry = new Date(user.expires_at).getTime();
      if (!Number.isFinite(expiry) || expiry <= Date.now()) return null;
    }
    return { id: user.id, phone: user.phone, role: user.role, jti, expiresAt: user.expires_at };
  } catch {
    return null;
  }
});

export async function getAdminUser(): Promise<AuthedUser | null> {
  const u = await getCurrentUser();
  return u && u.role === "admin" ? u : null;
}

export function sessionCookieOptions(secure: boolean) {
  return {
    httpOnly: true,
    sameSite: "lax" as const,
    // Secure uniquement si la requête est réellement en https : forcer Secure en production sur une URL
    // http fait rejeter le cookie par les anciens WebView (Android 5 à 7) et renvoie à la connexion.
    secure,
    path: "/",
    maxAge: 60 * 60 * 24 * 7,
  };
}
export async function setSessionCookie(token: string, secure: boolean): Promise<void> {
  const store = await cookies();
  store.set(COOKIE_NAME, token, sessionCookieOptions(secure));
}
export async function clearSessionCookie(): Promise<void> {
  const store = await cookies();
  store.delete(COOKIE_NAME);
}

/** https ? (Vercel envoie x-forwarded-proto ; en local http le cookie ne doit PAS être "secure"). */
export function isHttps(req: { headers: Headers; nextUrl: { protocol: string } }): boolean {
  const p = (req.headers.get("x-forwarded-proto") ?? req.nextUrl.protocol.replace(":", "")).split(",")[0].trim();
  return p === "https";
}
