import { providerFetch } from "@/lib/providerFetch";
// Pourquoi un flux refuse de jouer. Aucun résultat ne contient l'adresse ni les identifiants.

export interface Diagnosis {
  ok: boolean;
  cause: string;
  solution: string;
  account?: { status: string; expires: string | null; max: number; active: number };
}

export interface Failure { at: string; userId: number; streamId: string; reason: string }
const failures: Failure[] = ((globalThis as any).__snotFailures ??= []);

/** Garde les 30 derniers refus vus par le relais (effacés au redémarrage). */
export function recordFailure(userId: number, target: string, reason: string): void {
  const streamId = /\/(\d+)(\.\w+)?(\?|$)/.exec(target)?.[1] ?? "";
  failures.unshift({ at: new Date().toISOString(), userId, streamId, reason });
  failures.length = Math.min(failures.length, 30);
}
export const recentFailures = () => [...failures];

export function explainStatus(code: number): [string, string] {
  if (code === 458 || code === 456) return [`Code ${code} : connexions de l'abonnement toutes utilisées, ou session refusée.`, "Fermez les autres lectures, attendez une minute. Sinon, demandez plus de connexions au fournisseur."];
  if (code === 401 || code === 403) return [`Code ${code} : le fournisseur refuse l'accès.`, "Vérifiez identifiant, mot de passe, expiration, et si l'adresse IP du serveur est bloquée."];
  if (code === 404) return ["Code 404 : cette chaîne n'existe plus chez le fournisseur.", "Actualisez la playlist."];
  if (code === 429) return ["Code 429 : trop de demandes en peu de temps.", "Attendez quelques minutes avant de réessayer."];
  if (code >= 500) return [`Code ${code} : panne du serveur du fournisseur.`, "Réessayez plus tard ou signalez la chaîne au fournisseur."];
  return [`Code ${code} : réponse refusée par le fournisseur.`, "Transmettez ce code au fournisseur."];
}

function explainError(error: any): [string, string] {
  const code = error?.cause?.code ?? error?.code ?? "";
  if (error?.name === "TimeoutError" || error?.name === "AbortError") return ["Le fournisseur ne répond pas (délai dépassé).", "Réessayez plus tard."];
  if (code === "ENOTFOUND") return ["Le nom de domaine du fournisseur est introuvable.", "Vérifiez l'adresse de la playlist : elle a peut-être changé."];
  if (code === "ECONNREFUSED") return ["Le serveur du fournisseur refuse la connexion.", "Vérifiez le port ; le serveur est peut-être arrêté."];
  return [`Connexion impossible${code ? ` (${code})` : ""}.`, "Vérifiez l'adresse de la playlist et le réseau du serveur."];
}

async function readSome(res: Response, wanted: number, maxMs: number): Promise<number> {
  const reader = res.body!.getReader();
  const timer = setTimeout(() => void reader.cancel().catch(() => {}), maxMs);
  let bytes = 0;
  try {
    while (bytes < wanted) {
      const { done, value } = await reader.read();
      if (done) break;
      bytes += value.length;
    }
  } finally {
    clearTimeout(timer);
    void reader.cancel().catch(() => {});
  }
  return bytes;
}

async function testStream(url: string, ua: string, depth = 0): Promise<[boolean, string, string]> {
  const res = await providerFetch(url, { headers: { "User-Agent": ua, "Accept-Encoding": "identity" }, cache: "no-store", redirect: "follow", signal: AbortSignal.timeout(12000) });
  if (!res.ok || !res.body) {
    void res.body?.cancel().catch(() => {});
    return [false, ...explainStatus(res.status)];
  }
  const type = (res.headers.get("content-type") ?? "").toLowerCase();
  if (type.includes("text/html") || type.includes("json")) {
    void res.body.cancel().catch(() => {});
    return [false, "Le fournisseur renvoie une page au lieu de la vidéo.", "Souvent un abonnement expiré ou un blocage : contactez le fournisseur."];
  }
  if (type.includes("mpegurl") || /\.m3u8(\?|$)/i.test(res.url || url)) {
    const lines = (await res.text()).split(/\r?\n/).map((l) => l.trim());
    const media = lines.filter((l) => l && !l.startsWith("#"));
    if (!lines[0]?.startsWith("#EXTM3U") || !media.length) return [false, "La liste de lecture de la chaîne est vide.", "La source est coupée chez le fournisseur."];
    if (depth > 2) return [false, "Liste de lecture en boucle.", "Signalez la chaîne au fournisseur."];
    const master = lines.some((l) => l.startsWith("#EXT-X-STREAM-INF"));
    return testStream(new URL(media[master ? 0 : media.length - 1], res.url || url).toString(), ua, depth + 1);
  }
  const bytes = await readSome(res, 200_000, 8000);
  if (bytes < 10_000) return [false, "La connexion s'ouvre mais aucune image n'arrive.", "La source est coupée ou trop lente chez le fournisseur."];
  return [true, "Le serveur reçoit bien la vidéo.", "Si l'appareil ne la joue pas : format ou son non pris en charge, ou connexion trop lente côté client."];
}

/** État de l'abonnement Xtream, déduit de l'adresse du flux (…/live/identifiant/motdepasse/numéro). */
async function account(url: string, ua: string): Promise<Diagnosis["account"]> {
  try {
    const u = new URL(url);
    const m = /^(?:\/(?:live|movie|series))?\/([^/]+)\/([^/]+)\/\d+(?:\.\w+)?$/.exec(u.pathname);
    if (!m) return undefined;
    const api = `${u.origin}/player_api.php?username=${m[1]}&password=${m[2]}`;
    const res = await providerFetch(api, { headers: { "User-Agent": ua }, cache: "no-store", signal: AbortSignal.timeout(8000) });
    const info = (await res.json())?.user_info;
    if (!info) return undefined;
    const exp = Number(info.exp_date);
    return {
      status: String(info.status ?? "inconnu"),
      expires: exp > 0 ? new Date(exp * 1000).toISOString().slice(0, 10) : null,
      max: Number(info.max_connections) || 0,
      active: Number(info.active_cons) || 0,
    };
  } catch {
    return undefined;
  }
}

export async function diagnose(url: string, ua: string): Promise<Diagnosis> {
  // Abonnement lu AVANT le test, pour ne pas compter la connexion du diagnostic.
  const info = await account(url, ua);
  let result: [boolean, string, string];
  try {
    result = await testStream(url, ua);
  } catch (error) {
    result = [false, ...explainError(error)];
  }
  let [ok, cause, solution] = result;
  if (!ok && info) {
    if (info.status.toLowerCase() !== "active") [cause, solution] = [`Abonnement non actif (statut : ${info.status}).`, "Renouvelez l'abonnement chez le fournisseur."];
    else if (info.max > 0 && info.active >= info.max) [cause, solution] = [`Toutes les connexions sont prises (${info.active}/${info.max}).`, "Fermez une lecture, ou demandez plus de connexions au fournisseur."];
  }
  return { ok, cause, solution, account: info };
}
