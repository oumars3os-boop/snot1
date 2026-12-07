import { createHmac, timingSafeEqual } from "crypto";
import { authSecret } from "./secret";

// Adresses de lecture signées : le relais ne suit QUE des adresses fabriquées par le serveur
// (pas de proxy ouvert), et elles expirent.
const TTL_SECONDS = 12 * 3600;

function mac(data: string): string {
  return createHmac("sha256", Buffer.from(authSecret())).update(data).digest("hex");
}
function same(a: string, b: string): boolean {
  const x = Buffer.from(a), y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

export function signTarget(url: string): string {
  const u = new URL(url);
  if (u.protocol !== "http:" && u.protocol !== "https:") throw new Error("Protocole non pris en charge");
  const e = Math.floor(Date.now() / 1000) + TTL_SECONDS;
  return `/api/stream?u=${encodeURIComponent(u.toString())}&e=${e}&s=${mac(`${e}.${u.toString()}`)}`;
}

export function verifyTarget(u: string | null, e: string | null, s: string | null): string | null {
  if (!u || !e || !s) return null;
  const exp = Number(e);
  if (!Number.isFinite(exp) || exp < Date.now() / 1000) return null;
  if (!same(mac(`${exp}.${u}`), s)) return null;
  try {
    const p = new URL(u).protocol;
    return p === "http:" || p === "https:" ? u : null;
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

// Le relais est nécessaire si le site est en https et le flux en http (contenu mixte bloqué), ou si STREAM_PROXY=always.
export function needsRelay(url: string, siteIsHttps: boolean): boolean {
  return process.env.STREAM_PROXY === "always" || (siteIsHttps && url.startsWith("http://"));
}
