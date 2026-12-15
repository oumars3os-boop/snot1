import { NextRequest } from "next/server";
import { realtimeBus, type RealtimeEventPayload } from "@/lib/realtime";
import { getActiveAppTokenUser } from "@/lib/db";
import { createHash } from "crypto";

export const dynamic = "force-dynamic";

async function authenticateBearerToken(req: NextRequest) {
  const authHeader = req.headers.get("authorization") || req.nextUrl.searchParams.get("token") || "";
  const rawToken = authHeader.replace(/^Bearer\s+/i, "").trim();
  if (!rawToken) return null;

  const tokenHash = createHash("sha256").update(rawToken).digest("hex");
  return getActiveAppTokenUser(tokenHash);
}

export async function GET(req: NextRequest) {
  const user = await authenticateBearerToken(req);
  if (!user) {
    return new Response("Unauthorized", { status: 401 });
  }

  const stream = new ReadableStream({
    start(controller) {
      const encoder = new TextEncoder();
      controller.enqueue(encoder.encode(`data: ${JSON.stringify({ type: "connected", userId: user.id })}\n\n`));

      const listener = (event: RealtimeEventPayload) => {
        try {
          if (event.type === "client_list_update" && user.role !== "admin") return;
          const isForThisUser = user.role === "admin" || event.userId === undefined || event.userId === user.id;
          if (isForThisUser) {
            controller.enqueue(encoder.encode(`data: ${JSON.stringify(event)}\n\n`));
          }
        } catch {
          // Ignorer
        }
      };

      realtimeBus.on("event", listener);

      const interval = setInterval(() => {
        try {
          controller.enqueue(encoder.encode(": keepalive\n\n"));
        } catch {
          clearInterval(interval);
        }
      }, 15000);

      req.signal.addEventListener("abort", () => {
        clearInterval(interval);
        realtimeBus.off("event", listener);
      });
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache, no-transform, no-store",
      "Connection": "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}
