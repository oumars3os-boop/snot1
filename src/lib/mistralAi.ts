import { q, ensureDb, listAllChannelsFlat } from "@/lib/db";
import { proposeFolders } from "@/lib/aiOrganizer";
import { AFRICA_FOLDER, FOOT_FOLDER, isAfrican, isFrenchFootball } from "@/lib/priority";

export interface PriorityResult { africanCount: number; footCount: number; aiUsed: boolean; aiError?: string }

async function saveFolder(name: string, urls: string[], adminUserId: number) {
  const existing = await q(`SELECT id FROM channel_groups WHERE name = ? LIMIT 1`, [name]);
  const id = existing.length
    ? Number(existing[0].id)
    : Number((await q(`INSERT INTO channel_groups (name, created_by) VALUES (?, ?) RETURNING id`, [name, adminUserId]))[0].id);
  await q(`DELETE FROM channel_group_channels WHERE group_id = ?`, [id]);
  for (let i = 0; i < urls.length; i += 300) {
    const chunk = urls.slice(i, i + 300);
    await q(
      `INSERT INTO channel_group_channels (group_id, channel_url) VALUES ${chunk.map(() => "(?, ?)").join(", ")}`,
      chunk.flatMap((url) => [id, url]),
    );
  }
}

/** Repère les chaînes africaines et le foot en français (règles + IA Mistral) et les range en dossiers. */
export async function categorizeAndCreateFrenchGroup(adminUserId = 1): Promise<PriorityResult> {
  await ensureDb();
  const channels = await listAllChannelsFlat();
  if (!channels.length) return { africanCount: 0, footCount: 0, aiUsed: false };

  const african = new Set(channels.filter((c) => isAfrican(c.name, c.group)).map((c) => c.url));
  const foot = new Set(channels.filter((c) => isFrenchFootball(c.name, c.group)).map((c) => c.url));

  // L'IA complète les règles avec ce que les mots-clés ne reconnaissent pas.
  let aiUsed = false;
  let aiError: string | undefined;
  try {
    const folders = await proposeFolders(
      "Fais exactement deux dossiers. « AFRIQUE » : toutes les chaînes de pays africains ou destinées à l'Afrique. " +
        "« FOOT » : uniquement les chaînes de football diffusées en français. N'ajoute aucune autre chaîne.",
      null,
    );
    for (const folder of folders) {
      const target = /afri/i.test(folder.name) ? african : /foot/i.test(folder.name) ? foot : null;
      if (target) folder.urls.forEach((url) => target.add(url));
    }
    aiUsed = true;
  } catch (error) {
    aiError = error instanceof Error ? error.message : "IA indisponible";
    console.warn("[SnotAI] IA indisponible, règles locales seules :", aiError);
  }

  await saveFolder(AFRICA_FOLDER, [...african], adminUserId);
  await saveFolder(FOOT_FOLDER, [...foot], adminUserId);
  return { africanCount: african.size, footCount: foot.size, aiUsed, aiError };
}
