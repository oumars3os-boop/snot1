import { NextRequest, NextResponse } from "next/server";
import { jwtVerify } from "jose";
import { getHostMode, readHostEnv, redirectTarget, isAdminOnlyPath, normalizeHost } from "@/lib/hosts";

const PUBLIC_PAGES = ["/login", "/register"];
const PUBLIC_API_PREFIX = "/api/auth";
const COOKIE_NAME = "snot_token";

function isPublic(pathname: string): boolean {
  return (
    PUBLIC_PAGES.includes(pathname) ||
    pathname === PUBLIC_API_PREFIX ||
    pathname.startsWith(PUBLIC_API_PREFIX + "/")
  );
}

interface TokenPayload { sub?: string; role?: string; jti?: string; }

export async function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;

  const env = readHostEnv();
  const splitEnabled =
    env.adminHosts.length > 0 ||
    env.clientHosts.length > 0 ||
    Boolean(env.adminSubdomain || env.clientSubdomain);

  const hostHeader = req.headers.get("x-forwarded-host") ?? req.headers.get("host");
  const normalizedHost = normalizeHost(hostHeader);
  const mode = splitEnabled ? getHostMode(normalizedHost, env) : "any";

  // Page ouverte sur le mauvais host / sous-domaine -> redirection 308 vers la bonne interface
  if (splitEnabled) {
    const target = redirectTarget(mode, pathname, env, normalizedHost);
    if (target) {
      const url = new URL(target);
      url.search = req.nextUrl.search;
      return NextResponse.redirect(url, 308);
    }
  }

  const token = req.cookies.get(COOKIE_NAME)?.value;
  let payload: TokenPayload | null = null;
  if (token) {
    try {
      const secret = new TextEncoder().encode(process.env.AUTH_SECRET ?? "dev-secret-change-me");
      const { payload: p } = await jwtVerify(token, secret);
      payload = p as TokenPayload;
    } catch {
      payload = null;
    }
  }

  if (isPublic(pathname)) {
    if (payload && splitEnabled && mode === "admin" && payload.role === "client") {
      const targetHost = env.clientHosts[0] ?? (env.clientSubdomain && env.adminSubdomain ? normalizedHost.replace(env.adminSubdomain, env.clientSubdomain) : null);
      if (targetHost) return NextResponse.redirect(new URL(`https://${targetHost}/`));
    }
    return NextResponse.next();
  }

  if (!payload) {
    const loginUrl = new URL("/login", req.url);
    loginUrl.searchParams.set("next", pathname);
    return NextResponse.redirect(loginUrl);
  }

  // Pages admin : rôle admin exigé
  if (isAdminOnlyPath(pathname) && payload.role !== "admin") {
    if (splitEnabled && mode === "client") {
      const targetHost = env.adminHosts[0] ?? (env.adminSubdomain && env.clientSubdomain ? normalizedHost.replace(env.clientSubdomain, env.adminSubdomain) : null);
      if (targetHost) {
        const url = new URL(`https://${targetHost}${pathname}`);
        url.search = req.nextUrl.search;
        return NextResponse.redirect(url, 308);
      }
    }
    return NextResponse.redirect(new URL("/", req.url));
  }

  // Compte client sur l'URL admin -> redirigé vers l'URL client
  if (splitEnabled && mode === "admin" && payload.role === "client") {
    const targetHost = env.clientHosts[0] ?? (env.clientSubdomain && env.adminSubdomain ? normalizedHost.replace(env.adminSubdomain, env.clientSubdomain) : null);
    if (targetHost) {
      const url = new URL(`https://${targetHost}${pathname}`);
      url.search = req.nextUrl.search;
      return NextResponse.redirect(url, 308);
    }
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|icon.svg|.*\\..*).*)"],
};
