import { NextRequest, NextResponse } from "next/server";
import { jwtVerify } from "jose";
import { authSecret } from "@/lib/secret";
import { COOKIE_NAME } from "@/lib/constants";
import { DISABLED_HOSTS, SERVERS } from "@/lib/servers";
import { getHostMode, isAdminOnlyPath, readHostEnv, redirectTarget, roleAllowedOnHost } from "@/lib/hosts";

// Fichiers publics : connexion, et relais signés (leur signature suffit).
const PUBLIC = [
  "/login",
  "/register",
  "/api/auth",
  "/api/stream",
  "/api/img",
  "/api/health",
  "/api/version",
  "/api/v1",
];
const isPublic = (p: string) => PUBLIC.some((x) => p === x || p.startsWith(x + "/"));

export async function proxy(req: NextRequest) {
  const { pathname } = req.nextUrl;
  const isApi = pathname.startsWith("/api/");
  const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host");
  // Adresse fermée : les pages sont renvoyées vers l'adresse ouverte.
  if (!isApi && host && DISABLED_HOSTS.includes(host.split(",")[0].trim())) {
    return NextResponse.redirect(new URL(pathname + req.nextUrl.search, SERVERS[0].url));
  }
  const env = readHostEnv();
  const mode = getHostMode(host, env);

  // L'URL client ne donne jamais accès à l'administration.
  if (mode === "client" && isAdminOnlyPath(pathname)) {
    const target = redirectTarget(mode, pathname, env, host ?? undefined);
    if (!isApi && target) return NextResponse.redirect(target);
    return isApi ? NextResponse.json({ error: "Interdit" }, { status: 403 }) : NextResponse.redirect(new URL("/", req.url));
  }

  if (isPublic(pathname)) return NextResponse.next();

  let role: string | undefined;
  try {
    const token = req.cookies.get(COOKIE_NAME)?.value;
    if (token) role = String((await jwtVerify(token, authSecret())).payload.role ?? "");
  } catch {
    role = undefined;
  }

  if (!role || !roleAllowedOnHost(mode, role)) {
    if (isApi) return NextResponse.json({ error: "Non authentifié" }, { status: 401 });
    const url = new URL("/login", req.url);
    if (pathname !== "/") url.searchParams.set("next", pathname + req.nextUrl.search);
    return NextResponse.redirect(url);
  }
  if (isAdminOnlyPath(pathname) && role !== "admin") {
    return isApi ? NextResponse.json({ error: "Admin requis" }, { status: 403 }) : NextResponse.redirect(new URL("/", req.url));
  }
  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|icon.svg|.*\\..*).*)"],
};
