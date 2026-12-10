import fs from "fs";
import path from "path";
import bcrypt from "bcryptjs";
import { sql, ensureDb } from "../src/lib/db";

// Chargement automatique des fichiers .env / .env.local s'ils existent
function loadEnv() {
  for (const envFile of [".env.local", ".env"]) {
    const fullPath = path.resolve(process.cwd(), envFile);
    if (fs.existsSync(fullPath)) {
      const content = fs.readFileSync(fullPath, "utf-8");
      for (const line of content.split("\n")) {
        const trimmed = line.trim();
        if (!trimmed || trimmed.startsWith("#")) continue;
        const eqIdx = trimmed.indexOf("=");
        if (eqIdx > 0) {
          const key = trimmed.slice(0, eqIdx).trim();
          let val = trimmed.slice(eqIdx + 1).trim();
          if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
            val = val.slice(1, -1);
          }
          if (!process.env[key]) {
            process.env[key] = val;
          }
        }
      }
    }
  }
}

loadEnv();

async function seedAdmin() {
  const phone = process.env.ADMIN_PHONE || process.env.INITIAL_ADMIN_PHONE;
  const password = process.env.ADMIN_PASSWORD || process.env.INITIAL_ADMIN_PASSWORD;

  if (!phone || !password) {
    console.error("❌ ERREUR: Les variables d'environnement ADMIN_PHONE et ADMIN_PASSWORD sont requises.");
    console.error("Veuillez définir ADMIN_PHONE et ADMIN_PASSWORD dans votre environnement ou fichier .env.");
    process.exit(1);
  }

  const dbUrl = process.env.POSTGRES_URL || process.env.DATABASE_URL || process.env.LIBSQL_URL || process.env.TURSO_DATABASE_URL;
  if (!dbUrl || dbUrl.includes("@host:")) {
    console.error("❌ ERREUR: La variable de base de données (POSTGRES_URL, DATABASE_URL, TURSO_DATABASE_URL) est manquante ou invalide.");
    process.exit(1);
  }

  try {
    console.log("⏳ Initialisation et vérification des tables de la base de données...");
    await ensureDb();

    const existingUser = await sql`SELECT id, role FROM users WHERE phone = ${phone}`;

    const passwordHash = await bcrypt.hash(password, 10);

    if (existingUser.rows.length > 0) {
      const user = existingUser.rows[0];
      await sql`UPDATE users SET password_hash = ${passwordHash}, role = 'admin' WHERE id = ${user.id}`;
      console.log(`✅ Compte administrateur (${phone}) mis à jour avec succès.`);
    } else {
      await sql`INSERT INTO users (phone, password_hash, role) VALUES (${phone}, ${passwordHash}, 'admin')`;
      console.log(`✅ Compte administrateur (${phone}) créé avec succès.`);
    }
  } catch (error: any) {
    console.error("❌ Erreur lors de la création du compte administrateur:", error?.message ?? error);
    process.exit(1);
  }
}

seedAdmin();
