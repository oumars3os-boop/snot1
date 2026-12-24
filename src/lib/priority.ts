// Chaînes mises en premier plan : 1) africaines, 2) football en français, 3) le reste.
export const AFRICA_FOLDER = "🌍 Afrique (premier plan)";
export const FOOT_FOLDER = "⚽ Foot en français (premier plan)";

const clean = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase();

const AFRICAN = /\b(AFRIQUE|AFRICA|AFRICAN|AFRICABLE|AFR|COTE D.?IVOIRE|IVOIRE|IVOIRIEN\w*|SENEGAL\w*|CAMEROUN|CAMEROON|MALI|BURKINA|BENIN|TOGO|GUINEE|GUINEA|GABON\w*|CONGO\w*|RDC|NIGER|NIGERIA|GHANA|TCHAD|MADAGASCAR|RWANDA|BURUNDI|ALGERIE|ALGERIA|MAROC|MOROCCO|TUNISIE|TUNISIA|MAURITANIE|ANGOLA|KENYA|ETHIOPIA|NOLLYWOOD|RTI|ORTM|ORTB|CRTV|TFM|2STV|SENTV|NCI|RTNC|LC2|EQUINOXE)\b|(^|[^A-Z0-9])A\+(?![A-Z0-9])/;
const FRENCH = /\b(FR|FRA|FRANCE|FRENCH|FRANCAIS|FRANCAISE|VF)\b/;
const FOOTBALL = /\b(FOOT|FOOTBALL|LIGUE ?[12]|BEIN ?SPORTS?|DAZN)\b|CANAL ?\+? ?(SPORT|FOOT)/;
// Chaînes de sport francophones reconnaissables sans indication de langue.
const FRENCH_FOOT = /\b(RMC ?SPORT|L.?EQUIPE|LIGUE ?[12])\b|CANAL ?\+ ?(SPORT|FOOT)/;

export function isAfrican(name: string, group = ""): boolean {
  return AFRICAN.test(clean(`${group} | ${name}`));
}

export function isFrenchFootball(name: string, group = ""): boolean {
  const text = clean(`${group} | ${name}`);
  if (/\b(NFL|AMERICAN)\b/.test(text)) return false;
  return FRENCH_FOOT.test(text) || (FOOTBALL.test(text) && FRENCH.test(text));
}
