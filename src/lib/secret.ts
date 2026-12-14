// SESSION_SECRET is preferred; AUTH_SECRET remains supported for existing deployments.
export function authSecret(): Uint8Array {
  const s = process.env.SESSION_SECRET || process.env.AUTH_SECRET;
  if (!s) {
    if (process.env.NODE_ENV === "production") {
      throw new Error("SESSION_SECRET manquant : ajoutez-le dans les variables d'environnement (openssl rand -base64 32).");
    }
    return new TextEncoder().encode("dev-secret-change-me");
  }
  const secret = new TextEncoder().encode(s);
  if (secret.byteLength < 32) {
    throw new Error("SESSION_SECRET doit contenir au moins 32 octets aléatoires. Générez-en un avec `openssl rand -base64 32`.");
  }
  return secret;
}
