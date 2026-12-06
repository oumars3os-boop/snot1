import { NextRequest, NextResponse } from "next/server";
import { jwtVerify } from "jose";
import { authSecret } from "@/lib/secret";
import { getHostMode, readHostEnv, redirectTarget, isAdminOnlyPath, normalizeHost, roleAllowedOnHost } from "@/lib/hosts";

const PUBLIC_PAGES = ["/", "/movies", "/series", "/login", "/register", "/supabase-test", "/login-supabase"];
const PUBLIC_API_PREFIXES = ["/api/auth", "/api/stream", "/api/vod", "/api/channels", "/api/series"];
const COOKIE_NAME = "snot_token";

function isPublic(pathname: string): boolean {
  if (PUBLIC_PAGES.includes(pathname) || pathname.startsWith("/watch/") || pathname.startsWith("/series/")) return true;
  return PUBLIC_API_PREFIXES.some((prefix) => pathname === prefix || pathname.startsWith(prefix + "/"));
}

interface TokenPayload { sub?: string; role?: string; jti?: string; }

export async function proxy(req: NextRequest) {
  const { pathname } = req.nextUrl;

  const env = readHostEnv();
  const splitEnabled =
    env.adminHosts.length > 0 ||
    env.clientHosts.length > 0 ||
    Boolean(env.adminSubdomain || env.clientSubdomain);

  const hostHeader = req.headers.get("x-forwarded-host") ?? req.headers.get("host");
  const normalizedHost = normalizeHost(hostHeader);
  const mode = splitEnabled ? getHostMode(normalizedHost, env) : "any";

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
      const { payload: p } = await jwtVerify(token, authSecret());
      payload = p as TokenPayload;
    } catch {
      payload = null;
    }
  }

  let wrongRole = false;
  if (payload && splitEnabled && !roleAllowedOnHost(mode, payload.role)) {
    payload = null;
    wrongRole = true;
  }
  const finish = (res: NextResponse) => {
    if (wrongRole) res.cookies.delete(COOKIE_NAME);
    return res;
  };

  if (isPublic(pathname)) return finish(NextResponse.next());

  if (!payload) {
    if (pathname.startsWith("/api/")) {
      return finish(NextResponse.json({ error: "Non connecté" }, { status: 401 }));
    }
    const loginUrl = req.nextUrl.clone();
    loginUrl.pathname = "/login";
    loginUrl.search = "";
    loginUrl.searchParams.set("next", pathname);
    return finish(NextResponse.redirect(loginUrl));
  }

  if (isAdminOnlyPath(pathname) && payload.role !== "admin") {
    if (pathname.startsWith("/api/")) return NextResponse.json({ error: "Accès refusé" }, { status: 403 });
    const home = req.nextUrl.clone();
    home.pathname = "/";
    home.search = "";
    return NextResponse.redirect(home);
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|icon.svg|.*\\..*).*)"],
};
