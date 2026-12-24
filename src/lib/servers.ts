// Adresses du service. Pour rouvrir l'adresse 2 : mettre "enabled: true" ici, et remettre aussi
// son adresse dans MainActivity.java (application) et MainActivity.kt (TVCI), puis recompiler.
const ALL_SERVERS = [
  { url: "https://snot1-production.up.railway.app", label: "Adresse 1", enabled: true },
  { url: "http://135.126.194.109:3000", label: "Adresse 2", enabled: false }, // fermée
];

export const SERVERS = ALL_SERVERS.filter((s) => s.enabled);
export const DISABLED_HOSTS = ALL_SERVERS.filter((s) => !s.enabled).map((s) => new URL(s.url).host);
export const SINGLE_ADDRESS = SERVERS.length < 2;

export const isKnownServer = (url: unknown): url is string => SERVERS.some((s) => s.url === url);

export const OLD_SERVER_URL = SERVERS[0].url; // comptes déjà créés
export const NEW_SERVER_URL = SERVERS[SERVERS.length - 1].url; // nouveaux comptes
