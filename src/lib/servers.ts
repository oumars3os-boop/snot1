// Adresses que l'administrateur peut attribuer à un client.
// Garder la même liste que SERVER_URLS dans MainActivity.java.
export const SERVERS = [
  { url: "http://135.126.194.109:3000", label: "VPS (135.126.194.109)" },
  { url: "https://snot1-production.up.railway.app", label: "Railway" },
] as const;

export const isKnownServer = (url: unknown): url is string => SERVERS.some((s) => s.url === url);
