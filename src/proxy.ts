import { NextRequest, NextResponse } from "next/server";

export async function proxy(_req: NextRequest) {
  // Accès direct ouvert à l'ensemble du site et des APIs sans mot de passe
  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|icon.svg|.*\\..*).*)"],
};
