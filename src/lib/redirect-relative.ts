import { NextResponse } from "next/server";

export function redirectRelative(path: string, status = 303): NextResponse {
  if (!path.startsWith("/") || path.startsWith("//")) {
    throw new Error("Redirect target must be an internal path.");
  }
  return new NextResponse(null, { status, headers: { Location: path } });
}
