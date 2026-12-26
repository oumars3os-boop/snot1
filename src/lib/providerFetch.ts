import { ProxyAgent, fetch as undiciFetch } from "undici";

// Tout ce qui va chez le fournisseur passe par le proxy (VPS) quand PROVIDER_PROXY est défini.
// Exemple : PROVIDER_PROXY=http://snotv:motdepasse@135.126.194.109:3128
// Si le proxy est arrêté, les lectures échouent : il n'y a pas de connexion directe de secours.
export const PROVIDER_PROXY = process.env.PROVIDER_PROXY?.trim() || "";

let agent: ProxyAgent | undefined;

export const providerFetch: typeof fetch = (input, init) => {
  if (!PROVIDER_PROXY) return fetch(input, init);
  agent ??= new ProxyAgent(PROVIDER_PROXY);
  return undiciFetch(input as any, { ...(init as any), dispatcher: agent }) as unknown as Promise<Response>;
};
