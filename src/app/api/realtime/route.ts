import { NextRequest } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { realtimeBus, type RealtimeEventPayload } from "@/lib/realtime";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const user = await getCurrentUser();
  if (!user) {
    return new Response("Unauthorized", { status: 401 });
  }

  const stream = new ReadableStream({
    start(controller) {
      const encoder = new TextEncoder();

      // Message de bienvenue SSE
      controller.enqueue(encoder.encode(`data: ${JSON.stringify({ type: "connected", userId: user.id })}\n\n`));

      const listener = (event: RealtimeEventPayload) => {
        try {
          // Filtrage par destinataire : Admin reçoit tout, Client reçoit uniquement ce qui le concerne
          if (event.type === "client_list_update" && user.role !== "admin") return;
          const isForThisUser =
            user.role === "admin" ||
            event.userId === undefined ||
            event.userId === user.id;

          if (isForThisUser) {
            controller.enqueue(encoder.encode(`data: ${JSON.stringify(event)}\n\n`));
          }
        } catch {
          // Ignorer si la connexion est fermée
        }
      };

      realtimeBus.on("event", listener);

      // Ping toutes les 15s pour maintenir la connexion active (Keep-Alive)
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
      "X-Accel-Buffering": "no", // Désactive le buffering Nginx
    },
  });
}
