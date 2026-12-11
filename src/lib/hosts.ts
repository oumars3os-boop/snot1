// Séparation par URL et sous-domaine :
// ADMIN_HOST / CLIENT_HOST = hôtes complets (ex: admin.example.com, app.example.com)
// ADMIN_SUBDOMAIN / CLIENT_SUBDOMAIN = sous-domaines (ex: admin, app)
export type HostMode = "admin" | "client" | "any";

export interface HostEnv {
  adminHosts: string[];
  clientHosts: string[];
  adminSubdomain?: string;
  clientSubdomain?: string;
}

export function normalizeHost(host: string | null | undefined): string {
  if (!host) return "";
  return host.split(":")[0].trim().toLowerCase();
}

export function parseHostList(value: string | null | undefined): string[] {
  return (value ?? "").split(",").map((h) => normalizeHost(h)).filter((h) => h.length > 0);
}

export function readHostEnv(
  env: {
    ADMIN_HOST?: string;
    CLIENT_HOST?: string;
    ADMIN_SUBDOMAIN?: string;
    CLIENT_SUBDOMAIN?: string;
  } = {
    ADMIN_HOST: process.env.ADMIN_HOST,
    CLIENT_HOST: process.env.CLIENT_HOST,
    ADMIN_SUBDOMAIN: process.env.ADMIN_SUBDOMAIN,
    CLIENT_SUBDOMAIN: process.env.CLIENT_SUBDOMAIN,
  }
): HostEnv {
  const adminSub = (env.ADMIN_SUBDOMAIN ?? "").trim().toLowerCase();
  const clientSub = (env.CLIENT_SUBDOMAIN ?? "").trim().toLowerCase();
  return {
    adminHosts: parseHostList(env.ADMIN_HOST),
    clientHosts: parseHostList(env.CLIENT_HOST),
    adminSubdomain: adminSub || undefined,
    clientSubdomain: clientSub || undefined,
  };
}

export function getHostMode(hostHeader: string | null | undefined, env: HostEnv): HostMode {
  const host = normalizeHost(hostHeader);
  if (!host) return "any";

  if (env.adminHosts.length > 0 && env.adminHosts.includes(host)) return "admin";
  if (env.clientHosts.length > 0 && env.clientHosts.includes(host)) return "client";

  if (env.adminSubdomain && (host === env.adminSubdomain || host.startsWith(`${env.adminSubdomain}.`))) {
    return "admin";
  }
  if (env.clientSubdomain && (host === env.clientSubdomain || host.startsWith(`${env.clientSubdomain}.`))) {
    return "client";
  }

  return "any";
}

export const ADMIN_PAGE_PREFIXES = ["/playlists", "/programs", "/sessions", "/clients"];
export const ADMIN_API_PREFIXES = ["/api/playlists", "/api/programs", "/api/groups", "/api/sessions", "/api/clients"];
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

// Un compte admin ne se connecte que sur l'URL administrateur, un client que sur l'URL client.
// Sans séparation (mode "any"), tout le monde peut se connecter.
export function roleAllowedOnHost(mode: HostMode, role: string | undefined): boolean {
  if (mode === "admin") return role === "admin";
  if (mode === "client") return role === "client";
  return true;
}

export function redirectTarget(mode: HostMode, pathname: string, env: HostEnv, currentHost?: string): string | null {
  // L'URL client ne donne jamais accès aux pages d'administration : renvoi vers l'URL admin.
  if (mode === "client" && isAdminOnlyPath(pathname)) {
    if (env.adminHosts[0]) return `https://${env.adminHosts[0]}${pathname}`;
    if (env.adminSubdomain && env.clientSubdomain && currentHost) {
      const targetHost = currentHost.replace(env.clientSubdomain, env.adminSubdomain);
      return `https://${targetHost}${pathname}`;
    }
  }
  return null;
}
