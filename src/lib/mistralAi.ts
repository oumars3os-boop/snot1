import { q, ensureDb } from "@/lib/db";

const MISTRAL_API_URL = "https://api.mistral.ai/v1/chat/completions";

export async function categorizeAndCreateFrenchGroup(adminUserId: number = 1): Promise<{ frenchCount: number; africanCount: number }> {
  await ensureDb();

  // 1. Récupérer toutes les chaînes du catalogue
  const channels = (await q(`SELECT name, "group", url FROM playlist_channels`)) as Array<{ name: string; group: string | null; url: string }>;
  if (!channels.length) return { frenchCount: 0, africanCount: 0 };

  const mistralKey = process.env.MISTRAL_API_KEY?.trim();

  // --- FILTRAGE 1 : CHAÎNES FRANÇAISES (PRIORITÉ 1) ---
  const frenchRegex = /\b(FR|FRA|FRANCE|FRENCH|FRANCAIS|FRANÇAIS|TF1|FR2|FR3|FR4|FR5|M6|CANAL\+|CNEWS|BFM|RMC|BEIN|EUROSPORT|ARTE|TV5|W9|TMC|TFX|NRJ12|LCI|BFMTV|C8|CSTAR|GULLI|TF1 SERIES|6TER|RMC DECOUVERTE|CHALLENGE)\b/i;
  const candidateFrench = channels.filter(c => frenchRegex.test(`${c.name} ${c.group ?? ""}`));
  const frenchChannels: string[] = [];

  if (mistralKey && candidateFrench.length > 0) {
    try {
      console.log("[SnotAI] Tri intelligent des chaînes françaises par Mistral AI...");
      const batchNames = candidateFrench.slice(0, 100).map(c => c.name);
      const res = await fetch(MISTRAL_API_URL, {
        method: "POST",
        headers: { "Content-Type": "application/json", "Authorization": `Bearer ${mistralKey}` },
        body: JSON.stringify({
          model: "mistral-small-latest",
          messages: [
            { role: "system", content: "Réponds uniquement par un tableau JSON d'index (0-based) des chaînes qui sont des chaînes de télévision françaises ou généralistes francophones." },
            { role: "user", content: JSON.stringify(batchNames) }
          ],
          temperature: 0.1,
        }),
      });
      if (res.ok) {
        const data = await res.json();
        const indices = JSON.parse(data.choices?.[0]?.message?.content || "[]");
        if (Array.isArray(indices)) {
          for (const idx of indices) {
            if (candidateFrench[idx]) frenchChannels.push(candidateFrench[idx].url);
          }
        }
      }
    } catch (e) {
      console.warn("[SnotAI] Erreur Mistral (Français), utilisation du filtre local :", e);
    }
  }

  if (frenchChannels.length === 0) {
    for (const c of candidateFrench) frenchChannels.push(c.url);
  }

  // --- FILTRAGE 2 : CHAÎNES AFRICAINES (PRIORITÉ 2) ---
  const africanRegex = /\b(RTI|A\+|ORTM|CRTV|TFM|SENTV|LC2|CANAL 2|EQUINOXE|NCI|LIFETV|VOX|GABON|SENEGAL|CAMEROUN|CIV|MALI|CONGO|BURKINA|GUINEE|MADAGASCAR|AFRICA|AFRIQUE|NOLLYWOOD|NIGERIA|BENIN|TOGO|ORTM|RTB|RTS)\b/i;
  const candidateAfrican = channels.filter(c => africanRegex.test(`${c.name} ${c.group ?? ""}`));
  const africanChannels: string[] = [];

  if (mistralKey && candidateAfrican.length > 0) {
    try {
      console.log("[SnotAI] Tri intelligent des chaînes africaines par Mistral AI...");
      const batchNames = candidateAfrican.slice(0, 100).map(c => c.name);
      const res = await fetch(MISTRAL_API_URL, {
        method: "POST",
        headers: { "Content-Type": "application/json", "Authorization": `Bearer ${mistralKey}` },
        body: JSON.stringify({
          model: "mistral-small-latest",
          messages: [
            { role: "system", content: "Réponds uniquement par un tableau JSON d'index (0-based) des chaînes qui proviennent de pays africains ou de la diaspora africaine." },
            { role: "user", content: JSON.stringify(batchNames) }
          ],
          temperature: 0.1,
        }),
      });
      if (res.ok) {
        const data = await res.json();
        const indices = JSON.parse(data.choices?.[0]?.message?.content || "[]");
        if (Array.isArray(indices)) {
          for (const idx of indices) {
            if (candidateAfrican[idx]) africanChannels.push(candidateAfrican[idx].url);
          }
        }
      }
    } catch (e) {
      console.warn("[SnotAI] Erreur Mistral (Africaines), utilisation du filtre local :", e);
    }
  }

  if (africanChannels.length === 0) {
    for (const c of candidateAfrican) africanChannels.push(c.url);
  }

  // --- CRÉATION DES DOSSIERS ADMINISTRATEUR ---
  const saveGroup = async (groupName: string, urls: string[]) => {
    const existing = await q(`SELECT id FROM channel_groups WHERE name = ? LIMIT 1`, [groupName]);
    let gId: number;
    if (existing.length > 0) {
      gId = Number(existing[0].id);
      await q(`DELETE FROM channel_group_channels WHERE group_id = ?`, [gId]);
    } else {
      const res = await q(`INSERT INTO channel_groups (name, created_by) VALUES (?, ?) RETURNING id`, [groupName, adminUserId]);
      gId = Number(res[0]?.id ?? (await q(`SELECT last_insert_rowid() as id`))[0]?.id);
    }

    if (urls.length > 0 && gId) {
      const uniqueUrls = Array.from(new Set(urls));
      for (let i = 0; i < uniqueUrls.length; i += 300) {
        const chunk = uniqueUrls.slice(i, i + 300);
        const placeholders = chunk.map(() => "(?, ?)").join(", ");
        const args = chunk.flatMap(url => [gId, url]);
        await q(`INSERT INTO channel_group_channels (group_id, channel_url) VALUES ${placeholders}`, args);
      }
    }
  };

  await saveGroup("🇫🇷 Chaînes Françaises (Priorité IA Mistral)", frenchChannels);
  await saveGroup("🌍 Chaînes Africaines (IA Mistral)", africanChannels);

  console.log(`[SnotAI] Dossiers créés : ${frenchChannels.length} françaises et ${africanChannels.length} africaines triées par Mistral AI.`);
  return { frenchCount: frenchChannels.length, africanCount: africanChannels.length };
}
