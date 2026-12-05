import { createHmac, timingSafeEqual } from "crypto";
import { authSecret } from "./secret";

// Adresses de lecture signées : le relais ne suit QUE des adresses fabriquées par le serveur
// (pas de proxy ouvert), et elles expirent.
const TTL_SECONDS = 12 * 3600;

function mac(e: number, url: string): string {
  return createHmac("sha256", Buffer.from(authSecret())).update(`${e}.${url}`).digest("hex");
}

export function signTarget(url: string): string {
  const u = new URL(url);
  if (u.protocol !== "http:" && u.protocol !== "https:") throw new Error("Protocole non pris en charge");
  const e = Math.floor(Date.now() / 1000) + TTL_SECONDS;
  return `/api/stream?u=${encodeURIComponent(u.toString())}&e=${e}&s=${mac(e, u.toString())}`;
}

export function verifyTarget(u: string | null, e: string | null, s: string | null): string | null {
  if (!u || !e || !s) return null;
  const exp = Number(e);
  if (!Number.isFinite(exp) || exp < Date.now() / 1000) return null;
  const good = Buffer.from(mac(exp, u));
  const given = Buffer.from(s);
  if (good.length !== given.length || !timingSafeEqual(good, given)) return null;
  try {
    const p = new URL(u).protocol;
    return p === "http:" || p === "https:" ? u : null;
  } catch {
    return null;
  }
}

// Les chaînes Xtream sont stockées en .ts (flux continu, illisible dans un navigateur) : on lit leur version HLS (.m3u8).
export function toPlaybackUrl(url: string, kind: string): string {
  if (kind === "live" && /\/live\/[^/]+\/[^/]+\/[^/]+\.ts(\?.*)?$/.test(url)) return url.replace(/\.ts(\?.*)?$/, ".m3u8");
  return url;
}

// Le relais est nécessaire si le site est en https et le flux en http (contenu mixte bloqué), ou si STREAM_PROXY=always.
export function needsRelay(url: string, siteIsHttps: boolean): boolean {
  return process.env.STREAM_PROXY === "always" || (siteIsHttps && url.startsWith("http://"));
}
