export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    try {
      const { ensureDb } = await import("@/lib/db");
      await ensureDb();
      const { bootstrapAdmin } = await import("@/lib/bootstrapAdmin");
      await bootstrapAdmin();
      const { startAutoSync } = await import("@/lib/autoSync");
      startAutoSync();
      console.log("✅ Base de données initialisée et migrée automatiquement au démarrage de l'application.");
    } catch (e: any) {
      console.error("❌ Erreur lors de l'initialisation de la base de données au démarrage :", e?.message);
    }
  }
}
