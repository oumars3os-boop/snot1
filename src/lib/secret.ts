// Clé de signature des sessions. En production, AUTH_SECRET est obligatoire (sinon n'importe qui pourrait forger une session).
export function authSecret(): Uint8Array {
  const s = process.env.AUTH_SECRET;
  if (!s) {
    if (process.env.NODE_ENV === "production") {
      throw new Error("AUTH_SECRET manquant : ajoutez-le dans les variables d'environnement (openssl rand -base64 32).");
    }
    return new TextEncoder().encode("dev-secret-change-me");
  }
  const secret = new TextEncoder().encode(s);
  if (secret.byteLength < 32) {
    throw new Error("AUTH_SECRET doit contenir au moins 32 octets aléatoires. Générez-en un avec `openssl rand -base64 32`.");
  }
  return secret;
}
