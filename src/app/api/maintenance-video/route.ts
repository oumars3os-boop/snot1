import { providerFetch } from "@/lib/providerFetch";
import { NextRequest, NextResponse } from "next/server";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const upstream = await providerFetch("http://195.128.27.161/video/Maintenance2024.mp4", {
      cache: "no-store",
    });

    if (!upstream.ok) {
      return new NextResponse("Maintenance video unavailable", { status: 404 });
    }

    const headers = new Headers({
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "GET, OPTIONS",
      "Content-Type": upstream.headers.get("content-type") || "video/mp4",
    });

    const contentLength = upstream.headers.get("content-length");
    if (contentLength) headers.set("Content-Length", contentLength);

    return new Response(upstream.body, {
      status: upstream.status,
      headers,
    });
  } catch {
    return new NextResponse("Error streaming maintenance video", { status: 502 });
  }
}
