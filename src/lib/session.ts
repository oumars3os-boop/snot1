import { createSession, revokeOtherSessions } from "./db";

export async function openSession(userId: number, device: string | null, ip: string | null): Promise<string> {
  const jti = crypto.randomUUID();
  await revokeOtherSessions(userId, null); // une seule session active par compte
  await createSession(jti, userId, device, ip);
  return jti;
}
export { revokeOtherSessions };
