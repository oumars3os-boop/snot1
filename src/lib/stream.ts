import { createCipheriv, createDecipheriv, createHmac, randomBytes, timingSafeEqual } from "crypto";
import { authSecret } from "./secret";

// Adresses de lecture signées : le relais ne suit QUE des adresses fabriquées par le serveur
// (pas de proxy ouvert), et elles expirent.
const TTL_SECONDS = 12 * 3600;
export interface StreamAccess {
  userId: number;
  sessionJti?: string;
  appTokenHash?: string;
  vlcTokenHash?: string;
}

function mac(data: string): string {
  return createHmac("sha256", Buffer.from(authSecret())).update(data).digest("hex");
}
function encryptionKey(): Buffer {
  return createHmac("sha256", Buffer.from(authSecret())).update("snot-stream-url-v1").digest();
}
function encryptTarget(url: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", encryptionKey(), iv);
  const ciphertext = Buffer.concat([cipher.update(url, "utf8"), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), ciphertext]).toString("base64url");
}
function decryptTarget(token: string): string | null {
  try {
    const data = Buffer.from(token, "base64url");
    if (data.length < 29) return null;
    const decipher = createDecipheriv("aes-256-gcm", encryptionKey(), data.subarray(0, 12));
    decipher.setAuthTag(data.subarray(12, 28));
    return Buffer.concat([decipher.update(data.subarray(28)), decipher.final()]).toString("utf8");
  } catch {
    return null;
  }
}
function same(a: string, b: string): boolean {
  const x = Buffer.from(a), y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

export function signTarget(url: string, access: StreamAccess): string {
  const u = new URL(url);
  if (u.protocol !== "http:" && u.protocol !== "https:") throw new Error("Protocole non pris en charge");
  const credentials = [access.sessionJti, access.appTokenHash, access.vlcTokenHash].filter(Boolean);
  if (!Number.isSafeInteger(access.userId) || access.userId < 1 || credentials.length !== 1) {
    throw new Error("Contexte de compte ou session invalide.");
  }
  const e = Math.floor(Date.now() / 1000) + TTL_SECONDS;
  const uid = String(access.userId);
  const jti = access.sessionJti ?? "";
  const appTokenHash = access.appTokenHash ?? "";
  const vlcTokenHash = access.vlcTokenHash ?? "";
  const encryptedUrl = encryptTarget(u.toString());
  const signedData = `${e}.${encryptedUrl}.${uid}.${jti}.${appTokenHash}.${vlcTokenHash}`;
  const signature = mac(signedData);
  const params = new URLSearchParams({ u: encryptedUrl, e: String(e), s: signature });
  if (uid) params.set("uid", uid);
  if (jti) params.set("jti", jti);
  if (appTokenHash) params.set("ath", appTokenHash);
  if (vlcTokenHash) params.set("vth", vlcTokenHash);
  return `/api/stream?${params}`;
}

export function verifyTarget(
  u: string | null,
  e: string | null,
  s: string | null,
  userIdParam: string | null,
  sessionJti: string | null,
  appTokenHash: string | null,
  vlcTokenHash: string | null
): { url: string; access: StreamAccess } | null {
  if (!u || !e || !s) return null;
  const exp = Number(e);
  if (!Number.isFinite(exp) || exp < Date.now() / 1000) return null;
  const userId = userIdParam === null ? undefined : Number(userIdParam);
  const credentials = [sessionJti, appTokenHash, vlcTokenHash].filter(Boolean);
  if (!Number.isSafeInteger(userId) || userId! < 1 || credentials.length !== 1) return null;
  if (sessionJti !== null && !sessionJti.trim()) return null;
  if ((appTokenHash || vlcTokenHash) && !/^[a-f0-9]{64}$/i.test(appTokenHash ?? vlcTokenHash ?? "")) return null;
  const signatureData = `${exp}.${u}.${userId}.${sessionJti ?? ""}.${appTokenHash ?? ""}.${vlcTokenHash ?? ""}`;
  if (!same(mac(signatureData), s)) return null;
  const targetUrl = decryptTarget(u);
  if (!targetUrl) return null;
  try {
    const p = new URL(targetUrl).protocol;
    return p === "http:" || p === "https:"
      ? {
          url: targetUrl,
          access: {
            userId: userId!,
            sessionJti: sessionJti ?? undefined,
            appTokenHash: appTokenHash ?? undefined,
            vlcTokenHash: vlcTokenHash ?? undefined,
          },
        }
      : null;
  } catch {
    return null;
  }
}

// Images (affiches, logos) : les URL http:// sont bloquées par le navigateur sur un site https (contenu mixte).
// On les fait passer par /api/img (signé, SANS expiration → l'URL reste identique et le cache du navigateur/CDN fonctionne).
export function imgSrc(url: string | null | undefined): string | undefined {
  if (!url) return undefined;
  const t = url.trim();
  if (/^https:\/\//i.test(t)) return t;
  if (!/^http:\/\//i.test(t)) return undefined;
  try {
    return `/api/img?u=${encodeURIComponent(t)}&s=${mac(`img.${t}`)}`;
  } catch {
    return undefined;
  }
}
export function verifyImage(u: string | null, s: string | null): string | null {
  if (!u || !s || !same(mac(`img.${u}`), s)) return null;
  return /^https?:\/\//i.test(u) ? u : null;
}

// Les chaînes Xtream sont stockées en .ts (flux continu, illisible dans un navigateur) : on lit leur version HLS (.m3u8).
export function toPlaybackUrl(url: string, kind: string): string {
  if (kind !== "live") return url;
  if (/\/live\/[^/]+\/[^/]+\/[^/]+\.ts(\?.*)?$/.test(url)) return url.replace(/\.ts(\?.*)?$/, ".m3u8");
  if (/^https?:\/\/[^/]+\/[^/]+\/[^/]+\/\d+$/.test(url)) return `${url}.m3u8`; // style http://host:port/user/pass/12345
  return url;
}

// Les flux passent par le serveur applicatif sauf désactivation explicite.
export function needsRelay(url: string, siteIsHttps: boolean): boolean {
  return process.env.STREAM_PROXY !== "off" || (siteIsHttps && url.startsWith("http://"));
}
