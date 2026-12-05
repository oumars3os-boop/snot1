// v1.8.0 : garde JWT + séparation par URL (admin / client) via ADMIN_HOST / CLIENT_HOST
import { NextRequest, NextResponse } from "next/server";
import { jwtVerify } from "jose";
import { getHostMode, readHostEnv, redirectTarget, isAdminOnlyPath } from "@/lib/hosts";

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
  const splitEnabled = env.adminHosts.length > 0 && env.clientHosts.length > 0;
  const hostHeader = req.headers.get("x-forwarded-host") ?? req.headers.get("host");
  const mode = splitEnabled ? getHostMode(hostHeader, env) : "any";

  // Page ouverte sur le mauvais host -> redirection 308 vers la bonne URL
  if (splitEnabled) {
    const target = redirectTarget(mode, pathname, env);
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
      return NextResponse.redirect(new URL(`https://${env.clientHosts[0]}/`));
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
      const url = new URL(`https://${env.adminHosts[0]}${pathname}`);
      url.search = req.nextUrl.search;
      return NextResponse.redirect(url, 308);
    }
    return NextResponse.redirect(new URL("/", req.url));
  }

  // Compte client sur l'URL admin -> redirigé vers l'URL client
  if (splitEnabled && mode === "admin" && payload.role === "client") {
    const url = new URL(`https://${env.clientHosts[0]}${pathname}`);
    url.search = req.nextUrl.search;
    return NextResponse.redirect(url, 308);
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|icon.svg|.*\\..*).*)"],
};
