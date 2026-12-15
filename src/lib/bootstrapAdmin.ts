import bcrypt from "bcryptjs";
import { createUser, getUserByPhone, q, updateUserPasswordAndRevokeLogins } from "./db";
import { isValidPhone, normalizePhone } from "./phone";

/**
 * Crée ou répare le compte administrateur au démarrage à partir de
 * ADMIN_PHONE et ADMIN_PASSWORD. Sans ces variables, ne fait rien.
 */
export async function bootstrapAdmin(): Promise<void> {
  const phone = normalizePhone(process.env.ADMIN_PHONE ?? "");
  const password = process.env.ADMIN_PASSWORD ?? "";
  if (!phone && !password) return;
  if (!isValidPhone(phone) || !password) {
    console.error("Compte admin non créé : ADMIN_PHONE (8 à 15 chiffres) et ADMIN_PASSWORD sont requis.");
    return;
  }

  let user = await getUserByPhone(phone);
  if (!user) {
    await createUser(phone, await bcrypt.hash(password, 10), "admin");
    console.log("✅ Compte administrateur créé.");
    return;
  }
  if (!(await bcrypt.compare(password, user.password_hash))) {
    await updateUserPasswordAndRevokeLogins(user.id, await bcrypt.hash(password, 10));
    console.log("✅ Mot de passe administrateur mis à jour.");
  }
  if (user.role !== "admin") {
    await q(`UPDATE users SET role = 'admin', expires_at = NULL WHERE id = ?`, [user.id]);
    console.log("✅ Compte promu administrateur.");
  }
}
