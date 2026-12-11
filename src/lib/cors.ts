import type { NextRequest } from "next/server";

function configuredOrigin(request: NextRequest): string {
  const configured = (process.env.API_BASE_URL || process.env.NEXT_PUBLIC_APP_URL || "").trim();
  if (!configured) return request.nextUrl.origin;
  const url = new URL(configured);
  if (url.protocol !== "https:" && url.protocol !== "http:") {
    throw new Error("API_BASE_URL doit utiliser HTTP ou HTTPS.");
  }
  return url.origin;
}

export function streamCorsHeaders(request: NextRequest): Headers {
  const headers = new Headers({
    "Access-Control-Allow-Methods": "GET, OPTIONS",
    "Access-Control-Allow-Headers": "Range, Content-Type",
    "Vary": "Origin",
  });
  const origin = request.headers.get("origin");
  if (origin && origin === configuredOrigin(request)) {
    headers.set("Access-Control-Allow-Origin", origin);
  }
  return headers;
}
