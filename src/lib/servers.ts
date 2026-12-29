// Adresse du service.
const ALL_SERVERS = [
  { url: "http://93.113.206.229:3000", label: "Adresse 1 (VPS)", enabled: true },
];

export const SERVERS = ALL_SERVERS.filter((s) => s.enabled);
export const DISABLED_HOSTS = ALL_SERVERS.filter((s) => !s.enabled).map((s) => new URL(s.url).host);
export const SINGLE_ADDRESS = SERVERS.length < 2;

export const isKnownServer = (url: unknown): url is string => SERVERS.some((s) => s.url === url);

export const OLD_SERVER_URL = SERVERS[0].url; // comptes déjà créés
export const NEW_SERVER_URL = SERVERS[SERVERS.length - 1].url; // nouveaux comptes
