import { NextRequest, NextResponse } from "next/server";
import { jwtVerify } from "jose";
import { getHostMode, readHostEnv, redirectTarget, isAdminOnlyPath, normalizeHost, roleAllowedOnHost } from "@/lib/hosts";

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

  // Page d'administration ouverte sur l'URL client -> renvoi vers l'URL administrateur
  if (splitEnabled) {
    const target = redirectTarget(mode, pathname, env, normalizedHost);
    if (target) {
      const url = new URL(target);
      url.search = req.nextUrl.search;
      return NextResponse.redirect(url, 308);
    }
    // L'inscription admin n'existe pas sur l'URL client
    if (mode === "client" && pathname === "/register") {
      const url = req.nextUrl.clone();
      url.pathname = "/login";
      url.search = "";
      return NextResponse.redirect(url);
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

  // Le cookie appartient à un compte qui n'a pas le droit d'être sur cette URL : on l'ignore et on l'efface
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
    // API : réponse JSON plutôt qu'une redirection HTML
    if (pathname.startsWith("/api/")) {
      return finish(NextResponse.json({ error: "Non connecté" }, { status: 401 }));
    }
    const loginUrl = req.nextUrl.clone();
    loginUrl.pathname = "/login";
    loginUrl.search = "";
    loginUrl.searchParams.set("next", pathname);
    return finish(NextResponse.redirect(loginUrl));
  }

  // Pages admin : rôle admin exigé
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
