export interface Channel {
  id: string;        // "<playlistId>::<index>"
  name: string;
  logo?: string;
  group?: string;
  url: string;       // URL du flux (cle stable pour la curation client)
}
// Ne garde que les chaînes autorisées (sélection enregistrée par URL de flux).
export function filterAllowedChannels(all: Channel[], allowed: Set<string>): Channel[] {
  return all.filter((c) => allowed.has(c.url));
}
