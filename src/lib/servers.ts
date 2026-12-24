// Adresses que l'administrateur peut attribuer à un client.
// Garder la même liste que SERVER_URLS dans MainActivity.java.
export const SERVERS = [
  { url: "https://snot1-production.up.railway.app", label: "Adresse 1" },
  { url: "http://135.126.194.109:3000", label: "Adresse 2" },
] as const;

export const isKnownServer = (url: unknown): url is string => SERVERS.some((s) => s.url === url);

export const OLD_SERVER_URL = "https://snot1-production.up.railway.app"; // comptes déjà créés
export const NEW_SERVER_URL = "http://135.126.194.109:3000"; // nouveaux comptes
