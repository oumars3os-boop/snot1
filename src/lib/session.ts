import { createClientWebSession, createSession, revokeOtherSessions, getUserById } from "./db";
import { anonymizeIp } from "./auth";
import { emitRealtimeEvent } from "./realtime";

export async function openSession(userId: number, device: string | null, ip: string | null): Promise<string> {
  const jti = crypto.randomUUID();
  const user = await getUserById(userId);
  if (user && user.role === "client") {
    await createClientWebSession(jti, userId, device, anonymizeIp(ip));
    emitRealtimeEvent({ type: "session_revoked", userId });
  } else {
    await createSession(jti, userId, device, anonymizeIp(ip));
  }
  emitRealtimeEvent({ type: "client_list_update" });
  return jti;
}
export { revokeOtherSessions };
