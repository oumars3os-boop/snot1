import { createClient, type Client as LibsqlClient } from "@libsql/client";
import { Pool } from "pg";
import bcrypt from "bcryptjs";

// ─────────────────────────────────────────────────────────────────────────────
// Couche base de données unique, deux moteurs possibles :
//  • PostgreSQL (Supabase, Neon…)  → POSTGRES_URL ou DATABASE_URL commençant par postgres://
//  • SQLite distant/local (Turso)  → TURSO_DATABASE_URL (+ TURSO_AUTH_TOKEN) ou LIBSQL_URL, sinon file:local.db
// Les erreurs ne sont PLUS avalées : un problème de base se voit tout de suite (au lieu de listes vides).
// ─────────────────────────────────────────────────────────────────────────────

type Stmt = { text: string; args: any[] };

const PG_RE = /^postgres(ql)?:\/\//i;

function dbUrl(): string {
  const url =
    process.env.POSTGRES_URL ||
    process.env.DATABASE_URL ||
    process.env.LIBSQL_URL ||
    process.env.TURSO_DATABASE_URL ||
    "";
  if (url) return url.trim();
  if (process.env.VERCEL) {
    throw new Error(
      "Aucune base de données distante configurée sur Vercel. Ajoutez TURSO_DATABASE_URL + TURSO_AUTH_TOKEN (ou POSTGRES_URL) dans Settings → Environment Variables, puis redéployez."
    );
  }
  return "file:local.db";
}

const g = globalThis as unknown as { __snotLibsql?: LibsqlClient; __snotPg?: Pool; __snotInit?: Promise<void> };

function isPg(): boolean {
  return PG_RE.test(dbUrl());
}

function libsql(): LibsqlClient {
  if (!g.__snotLibsql) {
    g.__snotLibsql = createClient({
      url: dbUrl(),
      authToken: (process.env.LIBSQL_AUTH_TOKEN || process.env.TURSO_AUTH_TOKEN || "").trim() || undefined,
    });
  }
  return g.__snotLibsql;
}

function pg(): Pool {
  if (!g.__snotPg) {
    const raw = dbUrl();
    const u = new URL(raw);
    const local = ["localhost", "127.0.0.1"].includes(u.hostname);
    const noSsl = u.searchParams.get("sslmode") === "disable" || local;
    u.searchParams.delete("sslmode");
    u.searchParams.delete("supa");
    g.__snotPg = new Pool({
      connectionString: u.toString(),
      ssl: noSsl ? undefined : { rejectUnauthorized: false },
      max: 5,
      idleTimeoutMillis: 20000,
      connectionTimeoutMillis: 10000,
    });
    g.__snotPg.on("error", (e) => console.error("PG pool error:", e.message));
  }
  return g.__snotPg;
}

// "?" → "$1, $2…" pour PostgreSQL
function toPg(text: string): string {
  let i = 0;
  return text.replace(/\?/g, () => `$${++i}`);
}

function clean(v: any): any {
  return v === undefined ? null : v;
}

/** Exécute une requête ; les paramètres s'écrivent "?" quel que soit le moteur. */
export async function q(text: string, args: any[] = []): Promise<any[]> {
  if (isPg()) {
    const res = await pg().query(toPg(text), args.map(clean));
    return res.rows;
  }
  const res = await libsql().execute({ sql: text, args: args.map(clean) });
  return res.rows.map((r) => ({ ...r })) as any[];
}

/** Tagged template function `sql` permettant d'exécuter des requêtes paramétrées en utilisant la syntaxe `${...}`. */
export async function sql(strings: TemplateStringsArray, ...values: any[]): Promise<{ rows: any[] }> {
  let text = strings[0];
  for (let i = 1; i < strings.length; i++) {
    text += `?` + strings[i];
  }
  const rows = await q(text, values);
  return { rows };
}

/** Exécute plusieurs requêtes dans UNE transaction (tout ou rien). */
export async function tx(stmts: Stmt[]): Promise<void> {
  if (stmts.length === 0) return;
  if (isPg()) {
    const client = await pg().connect();
    try {
      await client.query("BEGIN");
      for (const s of stmts) await client.query(toPg(s.text), s.args.map(clean));
      await client.query("COMMIT");
    } catch (e) {
      await client.query("ROLLBACK").catch(() => {});
      throw e;
    } finally {
      client.release();
    }
    return;
  }
  const t = await libsql().transaction("write");
  try {
    const GROUP = 20; // quelques requêtes par aller-retour réseau
    for (let i = 0; i < stmts.length; i += GROUP) {
      await t.batch(stmts.slice(i, i + GROUP).map((s) => ({ sql: s.text, args: s.args.map(clean) })));
    }
    await t.commit();
  } catch (e) {
    await t.rollback().catch(() => {});
    throw e;
  } finally {
    t.close();
  }
}

function chunk<T>(a: T[], n: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < a.length; i += n) out.push(a.slice(i, i + n));
  return out;
}

// ── Schéma ───────────────────────────────────────────────────────────────────
function ddl(pgMode: boolean): string[] {
  const id = pgMode ? "SERIAL PRIMARY KEY" : "INTEGER PRIMARY KEY AUTOINCREMENT";
  const ts = pgMode ? "TIMESTAMPTZ NOT NULL DEFAULT now()" : "TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now'))";
  return [
    `CREATE TABLE IF NOT EXISTS users (
      id ${id}, phone TEXT UNIQUE NOT NULL, password_hash TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'client', expires_at TEXT, name TEXT, email TEXT,
      vod_enabled INTEGER NOT NULL DEFAULT 1, created_at ${ts})`,
    `CREATE TABLE IF NOT EXISTS sessions (
      jti TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      device TEXT, ip TEXT, created_at ${ts}, revoked INTEGER NOT NULL DEFAULT 0)`,
    `CREATE TABLE IF NOT EXISTS playlists (
      id ${id}, name TEXT NOT NULL, type TEXT NOT NULL, url TEXT,
      server TEXT, username TEXT, password TEXT, raw TEXT,
      active INTEGER NOT NULL DEFAULT 1, created_at ${ts})`,
    `CREATE TABLE IF NOT EXISTS playlist_channels (
      playlist_id INTEGER NOT NULL REFERENCES playlists(id) ON DELETE CASCADE,
      idx INTEGER NOT NULL, name TEXT NOT NULL, logo TEXT, "group" TEXT, url TEXT NOT NULL,
      PRIMARY KEY (playlist_id, idx))`,
    `CREATE TABLE IF NOT EXISTS xtream_items (
      playlist_id INTEGER NOT NULL REFERENCES playlists(id) ON DELETE CASCADE,
      kind TEXT NOT NULL, item_id TEXT NOT NULL, name TEXT NOT NULL, logo TEXT, "group" TEXT,
      ext TEXT, year TEXT, data TEXT, PRIMARY KEY (playlist_id, kind, item_id))`,
    `CREATE TABLE IF NOT EXISTS client_channels (
      client_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      channel_url TEXT NOT NULL, PRIMARY KEY (client_id, channel_url))`,
    `CREATE TABLE IF NOT EXISTS client_favorites (
      client_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      channel_url TEXT NOT NULL, PRIMARY KEY (client_id, channel_url))`,
    `CREATE TABLE IF NOT EXISTS client_preferences (
      client_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
      last_watched_url TEXT, startup_channel_url TEXT, auto_play INTEGER NOT NULL DEFAULT 1)`,
    // Index : listes triées/paginées et recherche beaucoup plus rapides
    `CREATE INDEX IF NOT EXISTS idx_xtream_list ON xtream_items (playlist_id, kind, name)`,
    `CREATE INDEX IF NOT EXISTS idx_xtream_group ON xtream_items (playlist_id, kind, "group")`,
    `CREATE INDEX IF NOT EXISTS idx_channels_group ON playlist_channels (playlist_id, "group")`,
    `CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions (user_id)`,
  ];
}

// Anciennes bases créées avec schema.sql (colonnes BOOLEAN) : on les convertit en INTEGER.
async function migratePg(): Promise<void> {
  const rows = await q(
    `SELECT table_name, column_name, data_type FROM information_schema.columns
     WHERE table_schema = current_schema() AND data_type = 'boolean'
       AND ((table_name = 'sessions' AND column_name = 'revoked') OR (table_name = 'playlists' AND column_name = 'active'))`
  );
  for (const r of rows) {
    const t = r.table_name, c = r.column_name;
    await q(`ALTER TABLE ${t} ALTER COLUMN ${c} DROP DEFAULT`);
    await q(`ALTER TABLE ${t} ALTER COLUMN ${c} TYPE INTEGER USING (CASE WHEN ${c} THEN 1 ELSE 0 END)`);
    await q(`ALTER TABLE ${t} ALTER COLUMN ${c} SET DEFAULT ${c === "active" ? 1 : 0}`);
  }
}

async function seedDefaultAdmin() {
  try {
    const phone = "0555448945";
    const password = "5544894";
    const name = "snotv";
    const hash = await bcrypt.hash(password, 10);
    const existing = await q(`SELECT id FROM users WHERE phone = ?`, [phone]);
    if (existing.length === 0) {
      await q(`INSERT INTO users (phone, password_hash, role, name, vod_enabled) VALUES (?, ?, 'admin', ?, 1)`, [phone, hash, name]);
    } else {
      await q(`UPDATE users SET password_hash = ?, role = 'admin', name = ?, vod_enabled = 1 WHERE id = ?`, [hash, name, existing[0].id]);
    }
  } catch (e: any) {
    console.error("Seed admin error:", e?.message);
  }
}

export function ensureDb(): Promise<void> {
  if (!g.__snotInit) {
    g.__snotInit = (async () => {
      const pgMode = isPg();
      const stmts = ddl(pgMode);
      if (pgMode) {
        await pg().query(stmts.join(";\n"));
        await migratePg().catch((e) => console.error("Migration PG ignorée :", e?.message));
        await pg().query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS expires_at TEXT`).catch(() => {});
        await pg().query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS name TEXT`).catch(() => {});
        await pg().query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS email TEXT`).catch(() => {});
        await pg().query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS vod_enabled INTEGER NOT NULL DEFAULT 1`).catch(() => {});
      } else {
        await libsql().executeMultiple(stmts.join(";\n"));
        await libsql().execute(`ALTER TABLE users ADD COLUMN expires_at TEXT`).catch(() => {});
        await libsql().execute(`ALTER TABLE users ADD COLUMN name TEXT`).catch(() => {});
        await libsql().execute(`ALTER TABLE users ADD COLUMN email TEXT`).catch(() => {});
        await libsql().execute(`ALTER TABLE users ADD COLUMN vod_enabled INTEGER NOT NULL DEFAULT 1`).catch(() => {});
      }
      await seedDefaultAdmin();
    })().catch((e) => {
      g.__snotInit = undefined; // on retentera à la prochaine requête
      throw e;
    });
  }
  return g.__snotInit;
}

// ── Utilitaires ──────────────────────────────────────────────────────────────
export function iso(v: any): string {
  if (!v) return "";
  if (v instanceof Date) return v.toISOString();
  const s = String(v);
  if (/[zZ]|[+-]\d\d:?\d\d$/.test(s)) return s;
  return s.replace(" ", "T") + "Z";
}
const likeEsc = (s: string) => s.replace(/[\\%_]/g, (m) => "\\" + m);

// ── Types ────────────────────────────────────────────────────────────────────
export interface UserRow {
  id: number;
  phone: string;
  name: string | null;
  email: string | null;
  password_hash: string;
  role: "admin" | "client";
  expires_at: string | null;
  created_at: string;
}
export interface SessionRow { jti: string; user_id: number; device: string | null; ip: string | null; created_at: string; revoked: number; }
export interface PlaylistRow { id: number; name: string; type: string; url: string | null; server: string | null; username: string | null; password: string | null; raw: string | null; active: number; created_at: string; }
export interface ClientRow {
  id: number;
  phone: string;
  name: string | null;
  email: string | null;
  role: string;
  expiresAt: string | null;
  vodEnabled: boolean;
  createdAt: string;
  channelCount: number;
  activeSessions: { jti: string; device: string | null; ip: string | null; createdAt: string }[];
}

// ── Utilisateurs ─────────────────────────────────────────────────────────────
export async function countUsers(): Promise<number> {
  await ensureDb();
  const r = await q(`SELECT COUNT(*) AS n FROM users`);
  return Number(r[0]?.n ?? 0);
}
export async function getUserByPhone(phone: string): Promise<UserRow | null> {
  await ensureDb();
  return ((await q(`SELECT * FROM users WHERE phone = ?`, [phone]))[0] as UserRow) ?? null;
}
export async function getUserById(id: number): Promise<UserRow | null> {
  await ensureDb();
  return ((await q(`SELECT * FROM users WHERE id = ?`, [id]))[0] as UserRow) ?? null;
}
export async function createUser(phone: string, passwordHash: string, role: "admin" | "client", name?: string, email?: string): Promise<UserRow> {
  await ensureDb();
  await q(`INSERT INTO users (phone, password_hash, role, name, email) VALUES (?, ?, ?, ?, ?)`, [phone, passwordHash, role, name || null, email || null]);
  const r = await q(`SELECT * FROM users WHERE phone = ?`, [phone]);
  if (!r[0]) throw new Error("Création du compte impossible (la base n'a rien renvoyé).");
  return r[0] as UserRow;
}
export async function updateClientExpiration(clientId: number, months: number): Promise<void> {
  await ensureDb();
  const d = new Date();
  d.setMonth(d.getMonth() + months);
  const expiresAt = d.toISOString();
  await q(`UPDATE users SET expires_at = ? WHERE id = ?`, [expiresAt, clientId]);
}
export async function setClientTest24h(clientId: number): Promise<void> {
  await ensureDb();
  const d = new Date(Date.now() + 24 * 3600 * 1000);
  const expiresAt = d.toISOString();
  await q(`UPDATE users SET expires_at = ? WHERE id = ? AND role = 'client'`, [expiresAt, clientId]);
}
export async function blockClient(clientId: number): Promise<void> {
  await ensureDb();
  await tx([
    { text: `UPDATE users SET expires_at = ? WHERE id = ?`, args: [new Date(0).toISOString(), clientId] },
    { text: `UPDATE sessions SET revoked = 1 WHERE user_id = ?`, args: [clientId] },
  ]);
}
export async function updateClientVod(clientId: number, enabled: boolean): Promise<void> {
  await ensureDb();
  await q(`UPDATE users SET vod_enabled = ? WHERE id = ? AND role = 'client'`, [enabled ? 1 : 0, clientId]);
}

export async function isVodEnabledForClient(clientId: number): Promise<boolean> {
  await ensureDb();
  const r = await q(`SELECT vod_enabled, role FROM users WHERE id = ?`, [clientId]);
  if (r.length === 0) return false;
  if (r[0].role === "admin") return true;
  return Number(r[0].vod_enabled ?? 1) !== 0;
}

export async function listClients(): Promise<ClientRow[]> {
  await ensureDb();
  const clients = await q(`
    SELECT u.id, u.phone, u.name, u.email, u.role, u.expires_at, u.vod_enabled, u.created_at, COUNT(cc.channel_url) AS channel_count
    FROM users u LEFT JOIN client_channels cc ON cc.client_id = u.id
    GROUP BY u.id, u.phone, u.name, u.email, u.role, u.expires_at, u.vod_enabled, u.created_at ORDER BY u.id DESC`);

  const out: ClientRow[] = [];
  for (const c of clients) {
    const sessions = await q(
      `SELECT jti, device, ip, created_at FROM sessions WHERE user_id = ? AND revoked = 0 ORDER BY created_at DESC`,
      [c.id]
    );
    out.push({
      id: c.id,
      phone: c.phone,
      name: c.name || null,
      email: c.email || null,
      role: c.role || "client",
      expiresAt: c.expires_at ? iso(c.expires_at) : null,
      vodEnabled: Number(c.vod_enabled ?? 1) !== 0,
      createdAt: iso(c.created_at),
      channelCount: Number(c.channel_count),
      activeSessions: sessions.map((s) => ({
        jti: s.jti,
        device: s.device,
        ip: s.ip,
        createdAt: iso(s.created_at),
      })),
    });
  }
  return out;
}
export async function updateUserPassword(id: number, hash: string): Promise<void> {
  await ensureDb();
  await q(`UPDATE users SET password_hash = ? WHERE id = ?`, [hash, id]);
}
export async function deleteUser(id: number): Promise<void> {
  await ensureDb();
  await tx([
    { text: `DELETE FROM client_channels WHERE client_id = ?`, args: [id] },
    { text: `DELETE FROM sessions WHERE user_id = ?`, args: [id] },
    { text: `DELETE FROM users WHERE id = ?`, args: [id] },
  ]);
}

// ── Sessions ─────────────────────────────────────────────────────────────────
export async function createSession(jti: string, userId: number, device: string | null, ip: string | null): Promise<void> {
  await ensureDb();
  await q(`INSERT INTO sessions (jti, user_id, device, ip, revoked) VALUES (?, ?, ?, ?, 0)`, [jti, userId, device, ip]);
}
/** Session valide = jeton connu en base et non révoqué. Une seule requête (utilisateur + session). */
export async function getActiveSessionUser(jti: string, userId: number): Promise<UserRow | null> {
  await ensureDb();
  const r = await q(
    `SELECT u.* FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.jti = ? AND s.user_id = ? AND s.revoked = 0`,
    [jti, userId]
  );
  return (r[0] as UserRow) ?? null;
}
export async function isSessionRevoked(jti: string): Promise<boolean> {
  await ensureDb();
  const r = await q(`SELECT revoked FROM sessions WHERE jti = ?`, [jti]);
  return !r[0] || Number(r[0].revoked) !== 0;
}
export async function revokeSession(jti: string): Promise<void> {
  await ensureDb();
  await q(`UPDATE sessions SET revoked = 1 WHERE jti = ?`, [jti]);
}
export async function revokeUserSession(userId: number, jti: string): Promise<void> {
  await ensureDb();
  await q(`UPDATE sessions SET revoked = 1 WHERE user_id = ? AND jti = ?`, [userId, jti]);
}
export async function revokeOtherSessions(userId: number, exceptJti: string | null): Promise<void> {
  await ensureDb();
  if (exceptJti) await q(`UPDATE sessions SET revoked = 1 WHERE user_id = ? AND jti <> ?`, [userId, exceptJti]);
  else await q(`UPDATE sessions SET revoked = 1 WHERE user_id = ?`, [userId]);
}
export async function listSessions(userId: number): Promise<SessionRow[]> {
  await ensureDb();
  const r = await q(`SELECT * FROM sessions WHERE user_id = ? ORDER BY created_at DESC LIMIT 50`, [userId]);
  return r.map((s) => ({ ...s, created_at: iso(s.created_at), revoked: Number(s.revoked) })) as SessionRow[];
}

// ── Playlists ────────────────────────────────────────────────────────────────
export async function createPlaylist(p: Omit<PlaylistRow, "id" | "active" | "created_at">): Promise<PlaylistRow> {
  await ensureDb();
  const r = await q(
    `INSERT INTO playlists (name, type, url, server, username, password, raw, active) VALUES (?, ?, ?, ?, ?, ?, ?, 1) RETURNING *`,
    [p.name, p.type, p.url, p.server, p.username, p.password, p.raw]
  );
  if (!r[0]) throw new Error("Création de la playlist impossible (la base n'a rien renvoyé).");
  return r[0] as PlaylistRow;
}
export async function listPlaylists(): Promise<PlaylistRow[]> {
  await ensureDb();
  return (await q(`SELECT * FROM playlists ORDER BY id DESC`)) as PlaylistRow[];
}
/** Liste des playlists avec leurs compteurs en UNE requête (au lieu de charger tout le catalogue). */
export async function listPlaylistsWithCounts() {
  await ensureDb();
  const r = await q(`
    SELECT p.id, p.name, p.type, p.url, p.server, p.active, p.created_at,
      (SELECT COUNT(*) FROM playlist_channels c WHERE c.playlist_id = p.id) AS channel_count,
      (SELECT COUNT(*) FROM xtream_items x WHERE x.playlist_id = p.id AND x.kind = 'movie') AS movie_count,
      (SELECT COUNT(*) FROM xtream_items x WHERE x.playlist_id = p.id AND x.kind = 'series') AS series_count
    FROM playlists p ORDER BY p.id DESC`);
  return r.map((x) => ({
    id: Number(x.id), name: x.name as string, type: x.type as string, url: x.url as string | null, server: x.server as string | null,
    active: Number(x.active) !== 0, createdAt: iso(x.created_at),
    channelCount: Number(x.channel_count), movieCount: Number(x.movie_count), seriesCount: Number(x.series_count),
  }));
}
export async function getPlaylist(id: number): Promise<PlaylistRow | null> {
  await ensureDb();
  return ((await q(`SELECT * FROM playlists WHERE id = ?`, [id]))[0] as PlaylistRow) ?? null;
}
export async function deletePlaylist(id: number): Promise<void> {
  await ensureDb();
  await tx([
    { text: `DELETE FROM playlist_channels WHERE playlist_id = ?`, args: [id] },
    { text: `DELETE FROM xtream_items WHERE playlist_id = ?`, args: [id] },
    { text: `DELETE FROM playlists WHERE id = ?`, args: [id] },
  ]);
}

// Remplacement en bloc : INSERT multi-lignes (150 lignes / requête) dans une seule transaction.
// Avant : 1 aller-retour réseau PAR ligne (des dizaines de milliers) → lent et risque de timeout.
export async function replacePlaylistChannels(playlistId: number, channels: { name: string; logo?: string; group?: string; url: string }[]): Promise<void> {
  await ensureDb();
  const stmts: Stmt[] = [{ text: `DELETE FROM playlist_channels WHERE playlist_id = ?`, args: [playlistId] }];
  const rows = channels.map((c, i) => ({ idx: i, ...c }));
  for (const part of chunk(rows, 150)) {
    stmts.push({
      text: `INSERT INTO playlist_channels (playlist_id, idx, name, logo, "group", url) VALUES ${part.map(() => "(?, ?, ?, ?, ?, ?)").join(", ")}`,
      args: part.flatMap((c) => [playlistId, c.idx, c.name, c.logo ?? null, c.group ?? null, c.url]),
    });
  }
  await tx(stmts);
}
export async function listPlaylistChannels(playlistId: number): Promise<{ idx: number; name: string; logo: string | null; group: string | null; url: string }[]> {
  await ensureDb();
  const r = await q(`SELECT idx, name, logo, "group", url FROM playlist_channels WHERE playlist_id = ? ORDER BY idx`, [playlistId]);
  return r.map((x) => ({ ...x, idx: Number(x.idx) })) as any[];
}
export async function replaceXtreamItems(playlistId: number, kind: "movie" | "series", items: { id: string; name: string; logo?: string; group?: string; ext?: string; year?: string }[]): Promise<void> {
  await ensureDb();
  const uniq = new Map<string, (typeof items)[number]>();
  for (const it of items) uniq.set(String(it.id), it); // doublons fournisseur : on garde le dernier (évite l'erreur de clé primaire)
  const stmts: Stmt[] = [{ text: `DELETE FROM xtream_items WHERE playlist_id = ? AND kind = ?`, args: [playlistId, kind] }];
  for (const part of chunk([...uniq.values()], 150)) {
    stmts.push({
      text: `INSERT INTO xtream_items (playlist_id, kind, item_id, name, logo, "group", ext, year) VALUES ${part.map(() => "(?, ?, ?, ?, ?, ?, ?, ?)").join(", ")}`,
      args: part.flatMap((it) => [playlistId, kind, String(it.id), it.name, it.logo ?? null, it.group ?? null, it.ext ?? null, it.year ?? null]),
    });
  }
  await tx(stmts);
}
export async function listXtreamItems(playlistId: number, kind: string): Promise<{ item_id: string; name: string; logo: string | null; group: string | null; ext: string | null; year: string | null }[]> {
  await ensureDb();
  return (await q(`SELECT item_id, name, logo, "group", ext, year FROM xtream_items WHERE playlist_id = ? AND kind = ? ORDER BY name`, [playlistId, kind])) as any[];
}

// ── Sélection de chaînes par client ──────────────────────────────────────────
export async function getClientChannelUrls(clientId: number): Promise<string[]> {
  await ensureDb();
  return (await q(`SELECT channel_url FROM client_channels WHERE client_id = ?`, [clientId])).map((x) => x.channel_url as string);
}
export async function setClientChannels(clientId: number, urls: string[]): Promise<void> {
  await ensureDb();
  const stmts: Stmt[] = [{ text: `DELETE FROM client_channels WHERE client_id = ?`, args: [clientId] }];
  for (const part of chunk([...new Set(urls)], 300)) {
    stmts.push({
      text: `INSERT INTO client_channels (client_id, channel_url) VALUES ${part.map(() => "(?, ?)").join(", ")}`,
      args: part.flatMap((u) => [clientId, u]),
    });
  }
  await tx(stmts);
}

// ── Catalogue paginé (recherche + filtre par groupe faits en SQL) ─────────────
export interface CatalogQuery { clientId?: number | null; q?: string; group?: string; limit: number; offset: number; }

async function clientRestriction(clientId?: number | null): Promise<{ sql: string; args: any[] }> {
  if (!clientId) return { sql: "", args: [] };
  const n = Number((await q(`SELECT COUNT(*) AS n FROM client_channels WHERE client_id = ?`, [clientId]))[0]?.n ?? 0);
  if (n === 0) return { sql: "", args: [] }; // aucune sélection enregistrée : le client voit tout le catalogue
  return { sql: ` AND pc.url IN (SELECT channel_url FROM client_channels WHERE client_id = ?)`, args: [clientId] };
}

export async function queryChannelsPage(o: CatalogQuery) {
  await ensureDb();
  const r = await clientRestriction(o.clientId);
  let where = `WHERE p.active = 1` + r.sql;
  const args: any[] = [...r.args];
  if (o.q) { where += ` AND LOWER(pc.name) LIKE ? ESCAPE '\\'`; args.push(`%${likeEsc(o.q.toLowerCase())}%`); }
  if (o.group) { where += ` AND pc."group" = ?`; args.push(o.group); }
  const from = `FROM playlist_channels pc JOIN playlists p ON p.id = pc.playlist_id ${where}`;
  const rows = await q(`SELECT pc.playlist_id, pc.idx, pc.name, pc.logo, pc."group" AS grp, pc.url ${from} ORDER BY pc.playlist_id, pc.idx`, args);

  const rawChannels = rows.map((x) => ({ id: `${x.playlist_id}::${x.idx}`, name: x.name as string, logo: (x.logo as string) || undefined, group: (x.grp as string) || undefined, url: x.url as string }));
  const { deduplicateAndPrioritizeChannels, sortChannels } = await import("./channels");
  const processed = sortChannels(deduplicateAndPrioritizeChannels(rawChannels));

  const start = o.offset;
  const end = start + o.limit;
  const sliced = processed.slice(start, end);

  return {
    total: processed.length,
    items: sliced.map((c) => ({ id: c.id, name: c.name, logo: c.logo, group: c.group })),
  };
}
export async function listChannelGroups(clientId?: number | null): Promise<string[]> {
  await ensureDb();
  const r = await clientRestriction(clientId);
  const rows = await q(
    `SELECT DISTINCT pc."group" AS grp FROM playlist_channels pc JOIN playlists p ON p.id = pc.playlist_id
     WHERE p.active = 1 AND pc."group" IS NOT NULL AND pc."group" <> ''${r.sql} ORDER BY grp`, r.args);
  return rows.map((x) => x.grp as string);
}
/** Chaîne précédente / suivante dans le même ordre que la liste (pour le zapping). */
export async function neighborChannels(clientId: number | null, playlistId: number, idx: number) {
  await ensureDb();
  const r = await clientRestriction(clientId);
  const base = `FROM playlist_channels pc JOIN playlists p ON p.id = pc.playlist_id WHERE p.active = 1${r.sql}`;
  const [prev, next] = await Promise.all([
    q(`SELECT pc.playlist_id, pc.idx ${base} AND (pc.playlist_id < ? OR (pc.playlist_id = ? AND pc.idx < ?)) ORDER BY pc.playlist_id DESC, pc.idx DESC LIMIT 1`, [...r.args, playlistId, playlistId, idx]),
    q(`SELECT pc.playlist_id, pc.idx ${base} AND (pc.playlist_id > ? OR (pc.playlist_id = ? AND pc.idx > ?)) ORDER BY pc.playlist_id, pc.idx LIMIT 1`, [...r.args, playlistId, playlistId, idx]),
  ]);
  const id = (x?: any) => (x ? `${x.playlist_id}::${x.idx}` : null);
  return { prev: id(prev[0]), next: id(next[0]) };
}
export async function getChannelRow(playlistId: number, idx: number) {
  await ensureDb();
  const r = await q(
    `SELECT pc.name, pc.url FROM playlist_channels pc JOIN playlists p ON p.id = pc.playlist_id
     WHERE pc.playlist_id = ? AND pc.idx = ? AND p.active = 1`, [playlistId, idx]);
  return (r[0] as { name: string; url: string }) ?? null;
}
export async function isChannelAllowedForClient(clientId: number, url: string): Promise<boolean> {
  await ensureDb();
  const n = Number((await q(`SELECT COUNT(*) AS n FROM client_channels WHERE client_id = ?`, [clientId]))[0]?.n ?? 0);
  if (n === 0) return true;
  return (await q(`SELECT 1 AS ok FROM client_channels WHERE client_id = ? AND channel_url = ?`, [clientId, url])).length > 0;
}
export async function listAllChannelsFlat() {
  await ensureDb();
  const rows = await q(
    `SELECT pc.playlist_id, pc.idx, pc.name, pc.logo, pc."group" AS grp, pc.url
     FROM playlist_channels pc JOIN playlists p ON p.id = pc.playlist_id WHERE p.active = 1 ORDER BY pc.playlist_id, pc.idx`);
  return rows.map((x) => ({ id: `${x.playlist_id}::${x.idx}`, name: x.name as string, logo: (x.logo as string) || undefined, group: (x.grp as string) || undefined, url: x.url as string }));
}

export async function queryXtreamPage(kind: "movie" | "series", o: { q?: string; group?: string; limit: number; offset: number }) {
  await ensureDb();
  let where = `WHERE p.active = 1 AND x.kind = ?`;
  const args: any[] = [kind];
  if (o.q) { where += ` AND LOWER(x.name) LIKE ? ESCAPE '\\'`; args.push(`%${likeEsc(o.q.toLowerCase())}%`); }
  if (o.group) { where += ` AND x."group" = ?`; args.push(o.group); }
  const from = `FROM xtream_items x JOIN playlists p ON p.id = x.playlist_id ${where}`;
  const [rows, cnt] = await Promise.all([
    q(`SELECT x.playlist_id, x.item_id, x.name, x.logo, x."group" AS grp, x.ext, x.year ${from} ORDER BY x.name LIMIT ? OFFSET ?`, [...args, o.limit, o.offset]),
    q(`SELECT COUNT(*) AS n ${from}`, args),
  ]);
  return {
    total: Number(cnt[0]?.n ?? 0),
    items: rows.map((x) => ({
      id: `${kind}::${x.playlist_id}::${x.item_id}`,
      title: x.name as string, logo: (x.logo as string) || undefined, group: (x.grp as string) || undefined, year: (x.year as string) || undefined,
    })),
  };
}
export async function listXtreamGroups(kind: "movie" | "series"): Promise<string[]> {
  await ensureDb();
  const rows = await q(
    `SELECT DISTINCT x."group" AS grp FROM xtream_items x JOIN playlists p ON p.id = x.playlist_id
     WHERE p.active = 1 AND x.kind = ? AND x."group" IS NOT NULL AND x."group" <> '' ORDER BY grp`, [kind]);
  return rows.map((x) => x.grp as string);
}
export async function getXtreamItemWithPlaylist(kind: "movie" | "series", playlistId: number | null, itemId: string) {
  await ensureDb();
  const r = await q(
    `SELECT x.playlist_id, x.item_id, x.name, x.logo, x.ext, x.year, p.server, p.username, p.password
     FROM xtream_items x JOIN playlists p ON p.id = x.playlist_id
     WHERE p.active = 1 AND x.kind = ? AND x.item_id = ? ${playlistId ? "AND x.playlist_id = ?" : ""} LIMIT 1`,
    playlistId ? [kind, itemId, playlistId] : [kind, itemId]);
  return (r[0] as { playlist_id: number; item_id: string; name: string; logo: string | null; ext: string | null; year: string | null; server: string; username: string; password: string }) ?? null;
}
export async function catalogCounts(): Promise<{ channels: number; movies: number; series: number }> {
  await ensureDb();
  const [c, m, s] = await Promise.all([
    q(`SELECT COUNT(*) AS n FROM playlist_channels pc JOIN playlists p ON p.id = pc.playlist_id WHERE p.active = 1`),
    q(`SELECT COUNT(*) AS n FROM xtream_items x JOIN playlists p ON p.id = x.playlist_id WHERE p.active = 1 AND x.kind = 'movie'`),
    q(`SELECT COUNT(*) AS n FROM xtream_items x JOIN playlists p ON p.id = x.playlist_id WHERE p.active = 1 AND x.kind = 'series'`),
  ]);
  return { channels: Number(c[0]?.n ?? 0), movies: Number(m[0]?.n ?? 0), series: Number(s[0]?.n ?? 0) };
}
