// Séparation par URL (v1.8.0) : ADMIN_HOST = URL admin, CLIENT_HOST = URL client.
// Variables vides => une seule URL, comportement classique.
export type HostMode = "admin" | "client" | "any";
export interface HostEnv { adminHosts: string[]; clientHosts: string[]; }

export function normalizeHost(host: string | null | undefined): string {
  if (!host) return "";
  return host.split(":")[0].trim().toLowerCase();
}
export function parseHostList(value: string | null | undefined): string[] {
  return (value ?? "").split(",").map((h) => normalizeHost(h)).filter((h) => h.length > 0);
}
export function readHostEnv(
  env: { ADMIN_HOST?: string; CLIENT_HOST?: string } = {
    ADMIN_HOST: process.env.ADMIN_HOST,
    CLIENT_HOST: process.env.CLIENT_HOST,
  }
): HostEnv {
  return { adminHosts: parseHostList(env.ADMIN_HOST), clientHosts: parseHostList(env.CLIENT_HOST) };
}
export function getHostMode(hostHeader: string | null | undefined, env: HostEnv): HostMode {
  const host = normalizeHost(hostHeader);
  if (host && env.adminHosts.includes(host)) return "admin";
  if (host && env.clientHosts.includes(host)) return "client";
  return "any";
}

export const ADMIN_PAGE_PREFIXES = ["/playlists", "/sessions", "/clients"];
export const ADMIN_API_PREFIXES = ["/api/playlists", "/api/sessions", "/api/clients"];
export const CLIENT_PAGE_PREFIXES = ["/movies", "/series", "/watch"];
export const CLIENT_API_PREFIXES = ["/api/channels", "/api/vod", "/api/series"];

function matchesPrefix(pathname: string, prefixes: string[]): boolean {
  return prefixes.some((p) => pathname === p || pathname.startsWith(p + "/"));
}
export function isAdminOnlyPath(pathname: string): boolean {
  return matchesPrefix(pathname, ADMIN_PAGE_PREFIXES) || matchesPrefix(pathname, ADMIN_API_PREFIXES);
}
export function isClientOnlyPath(pathname: string): boolean {
  return matchesPrefix(pathname, CLIENT_PAGE_PREFIXES) || matchesPrefix(pathname, CLIENT_API_PREFIXES);
}
export function redirectTarget(mode: HostMode, pathname: string, env: HostEnv): string | null {
  if (mode === "admin" && isClientOnlyPath(pathname)) {
    const h = env.clientHosts[0];
    return h ? `https://${h}${pathname}` : null;
  }
  if (mode === "client" && isAdminOnlyPath(pathname)) {
    const h = env.adminHosts[0];
    return h ? `https://${h}${pathname}` : null;
  }
  return null;
}
