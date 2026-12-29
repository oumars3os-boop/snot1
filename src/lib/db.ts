import { deduplicateAndPrioritizeChannels, filterAllowedChannels, sortChannels, type Channel } from "./channels";
import { AFRICA_FOLDER, FOOT_FOLDER, isAfrican, isFrenchFootball } from "./priority";
import { headers } from "next/headers";
import { SERVERS, SINGLE_ADDRESS, NEW_SERVER_URL, OLD_SERVER_URL } from "./servers";
import { createClient, type Client as LibsqlClient } from "@libsql/client";
import { Pool } from "pg";

// ─────────────────────────────────────────────────────────────────────────────
// Couche base de données unique, deux moteurs possibles :
//  • PostgreSQL (Supabase, Neon…)  → POSTGRES_URL ou DATABASE_URL commençant par postgres://
//  • SQLite distant/local (Turso)  → TURSO_DATABASE_URL (+ TURSO_AUTH_TOKEN) ou LIBSQL_URL, sinon file:local.db
// Les erreurs ne sont PLUS avalées : un problème de base se voit tout de suite (au lieu de listes vides).
// ─────────────────────────────────────────────────────────────────────────────

type Stmt = { text: string; args: any[] };

const PG_RE = /^postgres(ql)?:\/\//i;

function dbUrl(): string {
  const url = (
    process.env.TURSO_DATABASE_URL ||
    process.env.DATABASE_URL ||
    process.env.POSTGRES_URL ||
    process.env.LIBSQL_URL ||
    ""
  ).replace(/^[*"'\s]+|[*"'\s]+$/g, "").trim();

  if (url) return url;
  if (process.env.NODE_ENV === "production" || process.env.RAILWAY_ENVIRONMENT || process.env.RAILWAY_PROJECT_ID || process.env.VERCEL) {
    throw new Error(
      "Aucune base de données distante configurée. Veuillez définir TURSO_DATABASE_URL + TURSO_AUTH_TOKEN dans les variables d'environnement."
    );
  }
  return "file:local.db";
}

export function databaseDiagnostic(error: unknown): { code: string; message: string } {
  const detail = error instanceof Error ? error.message : String(error);
  if (/400|SERVER_ERROR.*400|Server returned HTTP status 400/i.test(detail)) {
    return {
      code: "TURSO_BAD_REQUEST_400",
      message: "La base distante Turso/libSQL renvoie une erreur HTTP 400 Bad Request. Vérifiez que TURSO_DATABASE_URL et TURSO_AUTH_TOKEN sont valides et ne contiennent pas de guillemets ou d'espaces superflus.",
    };
  }
  if (/jeton Turso manquant|TURSO_AUTH_TOKEN.*(?:missing|required|not set)/i.test(detail)) {
    return {
      code: "TURSO_TOKEN_MISSING",
      message: "Jeton Turso manquant. Configurez TURSO_AUTH_TOKEN côté serveur pour l'URL de base distante.",
    };
  }
  if (/\b401\b|unauthori[sz]ed|not authorized/i.test(detail)) {
    return {
      code: "DATABASE_AUTH_REJECTED",
      message: "La base distante refuse l'accès. Vérifiez que le jeton d'accès correspond à l'URL de base configurée.",
    };
  }
  if (/ECONN|fetch failed|timed? ?out|ENOTFOUND|EAI_AGAIN|network/i.test(detail)) {
    return {
      code: "DATABASE_UNREACHABLE",
      message: "La base distante ne répond pas. Vérifiez son URL, sa disponibilité et l'accès réseau sortant du serveur.",
    };
  }
  if (/no such table|does not exist|undefined table|no such column|undefined column/i.test(detail)) {
    return {
      code: "DATABASE_SCHEMA_ERROR",
      message: "Le schéma de la base est incomplet. Vérifiez les migrations du schéma avant de relancer l'application.",
    };
  }
  return {
    code: "DATABASE_ERROR",
    message: "Erreur lors de l'accès à la base de données. Consultez les journaux du serveur.",
  };
}

const g = globalThis as unknown as { __snotLibsql?: LibsqlClient; __snotPg?: Pool; __snotInit?: Promise<void> };

function isPg(): boolean {
  return PG_RE.test(dbUrl());
}

function libsql(): LibsqlClient {
  if (!g.__snotLibsql) {
    let url = dbUrl();
    url = url.replace(/^[*"'\s]+|[*"'\s]+$/g, "").trim();
    // Convertir automatiquement libsql:// en https:// pour forcer l'API HTTP (évite les erreurs 426 Upgrade Required)
    if (/^libsql:\/\//i.test(url)) {
      url = url.replace(/^libsql:\/\//i, "https://");
    }
    const authToken = (process.env.LIBSQL_AUTH_TOKEN || process.env.TURSO_AUTH_TOKEN || "").replace(/^[*"'\s]+|[*"'\s]+$/g, "").trim();
    if (/^https:\/\//i.test(url) && !authToken) {
      throw new Error("Jeton Turso manquant : configurez TURSO_AUTH_TOKEN côté serveur.");
    }
    g.__snotLibsql = createClient({
      url,
      authToken: authToken || undefined,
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
// Catalogue trié et sans doublons gardé en mémoire : le recalculer à chaque clic est lent.
// Vidé à chaque écriture qui le concerne ; les 60 s couvrent les écritures d'un autre serveur.
const CATALOG_TTL_MS = 60_000;
const catalogCache: Map<string, { at: number; data: Promise<any> }> =
  ((globalThis as any).__snotCatalog ??= new Map());
const touchesCatalog = (sql: string) =>
  /^\s*(INSERT|UPDATE|DELETE|REPLACE)\b/i.test(sql) &&
  /\b(playlists|playlist_channels|channel_health|channel_groups|channel_group_channels)\b/i.test(sql);

export async function q(text: string, args: any[] = []): Promise<any[]> {
  let rows: any[];
  if (isPg()) {
    rows = (await pg().query(toPg(text), args.map(clean))).rows;
  } else {
    const res = await libsql().execute({ sql: text, args: args.map(clean) });
    rows = res.rows.map((r) => ({ ...r })) as any[];
  }
  if (touchesCatalog(text)) catalogCache.clear();
  return rows;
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
async function runTx(stmts: Stmt[]): Promise<void> {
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
export async function tx(stmts: Stmt[]): Promise<void> {
  await runTx(stmts);
  if (stmts.some((s) => touchesCatalog(s.text))) catalogCache.clear();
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
  const expiry = pgMode ? "TIMESTAMPTZ NOT NULL" : "TEXT NOT NULL";
  return [
    `CREATE TABLE IF NOT EXISTS users (
      id ${id}, mac TEXT UNIQUE, phone TEXT UNIQUE, password_hash TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'client', expires_at TEXT, name TEXT, email TEXT,
      vod_enabled INTEGER NOT NULL DEFAULT 1, favorites_customized INTEGER NOT NULL DEFAULT 0,
      vlc_token TEXT, created_at ${ts})`,
    `CREATE TABLE IF NOT EXISTS sessions (
      jti TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      device TEXT, ip TEXT, created_at ${ts}, revoked INTEGER NOT NULL DEFAULT 0)`,
    `CREATE TABLE IF NOT EXISTS app_tokens (
      token_hash TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      device_id TEXT NOT NULL, device_name TEXT NOT NULL, expires_at ${expiry},
      revoked_at TEXT, created_at ${ts})`,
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
    `CREATE TABLE IF NOT EXISTS channel_groups (
      id ${id}, name TEXT NOT NULL, created_by INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      created_at ${ts})`,
    `CREATE TABLE IF NOT EXISTS channel_group_channels (
      group_id INTEGER NOT NULL REFERENCES channel_groups(id) ON DELETE CASCADE,
      channel_url TEXT NOT NULL, PRIMARY KEY (group_id, channel_url))`,
    `CREATE TABLE IF NOT EXISTS client_preferences (
      client_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
      last_watched_url TEXT, startup_channel_url TEXT, auto_play INTEGER NOT NULL DEFAULT 1)`,
    `CREATE TABLE IF NOT EXISTS subscriptions (
      id ${id}, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      statut TEXT NOT NULL DEFAULT 'actif', nb_chaines_max INTEGER NOT NULL DEFAULT 20000)`,
    `CREATE TABLE IF NOT EXISTS channel_health (
      url TEXT PRIMARY KEY, score INTEGER NOT NULL, checked_at TEXT NOT NULL)`,
  ];
}

const migrationColumns: Record<string, { name: string; definition: string }[]> = {
  users: [
    { name: "id", definition: "id INTEGER" },
    { name: "mac", definition: "mac TEXT" },
    { name: "phone", definition: "phone TEXT" },
    { name: "password_hash", definition: "password_hash TEXT" },
    { name: "role", definition: "role TEXT NOT NULL DEFAULT 'client'" },
    { name: "expires_at", definition: "expires_at TEXT" },
    { name: "name", definition: "name TEXT" },
    { name: "email", definition: "email TEXT" },
    { name: "vod_enabled", definition: "vod_enabled INTEGER NOT NULL DEFAULT 1" },
    { name: "favorites_customized", definition: "favorites_customized INTEGER NOT NULL DEFAULT 0" },
    { name: "vlc_token", definition: "vlc_token TEXT" },
    { name: "server_url", definition: "server_url TEXT" },
    { name: "created_at", definition: "created_at TEXT" },
  ],
  sessions: [
    { name: "jti", definition: "jti TEXT" },
    { name: "user_id", definition: "user_id INTEGER" },
    { name: "device", definition: "device TEXT" },
    { name: "ip", definition: "ip TEXT" },
    { name: "created_at", definition: "created_at TEXT" },
    { name: "revoked", definition: "revoked INTEGER NOT NULL DEFAULT 0" },
  ],
  app_tokens: [
    { name: "token_hash", definition: "token_hash TEXT" },
    { name: "user_id", definition: "user_id INTEGER" },
    { name: "device_id", definition: "device_id TEXT" },
    { name: "device_name", definition: "device_name TEXT" },
    { name: "expires_at", definition: "expires_at TEXT" },
    { name: "revoked_at", definition: "revoked_at TEXT" },
    { name: "created_at", definition: "created_at TEXT" },
  ],
  playlists: [
    { name: "id", definition: "id INTEGER" },
    { name: "name", definition: "name TEXT" },
    { name: "type", definition: "type TEXT" },
    { name: "url", definition: "url TEXT" },
    { name: "server", definition: "server TEXT" },
    { name: "username", definition: "username TEXT" },
    { name: "password", definition: "password TEXT" },
    { name: "raw", definition: "raw TEXT" },
    { name: "address", definition: "address TEXT" },
    { name: "active", definition: "active INTEGER NOT NULL DEFAULT 1" },
    { name: "created_at", definition: "created_at TEXT" },
  ],
  playlist_channels: [
    { name: "playlist_id", definition: "playlist_id INTEGER" },
    { name: "idx", definition: "idx INTEGER" },
    { name: "name", definition: "name TEXT" },
    { name: "logo", definition: "logo TEXT" },
    { name: "group", definition: '"group" TEXT' },
    { name: "url", definition: "url TEXT" },
  ],
  xtream_items: [
    { name: "playlist_id", definition: "playlist_id INTEGER" },
    { name: "kind", definition: "kind TEXT" },
    { name: "item_id", definition: "item_id TEXT" },
    { name: "name", definition: "name TEXT" },
    { name: "logo", definition: "logo TEXT" },
    { name: "group", definition: '"group" TEXT' },
    { name: "ext", definition: "ext TEXT" },
    { name: "year", definition: "year TEXT" },
    { name: "data", definition: "data TEXT" },
  ],
  client_channels: [
    { name: "client_id", definition: "client_id INTEGER" },
    { name: "channel_url", definition: "channel_url TEXT" },
  ],
  client_favorites: [
    { name: "client_id", definition: "client_id INTEGER" },
    { name: "channel_url", definition: "channel_url TEXT" },
  ],
  client_preferences: [
    { name: "client_id", definition: "client_id INTEGER" },
    { name: "last_watched_url", definition: "last_watched_url TEXT" },
    { name: "startup_channel_url", definition: "startup_channel_url TEXT" },
    { name: "auto_play", definition: "auto_play INTEGER NOT NULL DEFAULT 1" },
  ],
  subscriptions: [
    { name: "id", definition: "id INTEGER" },
    { name: "user_id", definition: "user_id INTEGER" },
    { name: "statut", definition: "statut TEXT NOT NULL DEFAULT 'actif'" },
    { name: "nb_chaines_max", definition: "nb_chaines_max INTEGER NOT NULL DEFAULT 20000" },
  ],
};

async function ensureLibsqlColumns(table: string, columns: { name: string; definition: string }[]): Promise<void> {
  const result = await libsql().execute(`PRAGMA table_info("${table}")`);
  const existing = new Set(result.rows.map((row) => String(row.name)));
  for (const column of columns) {
    if (!existing.has(column.name)) {
      await libsql().execute(`ALTER TABLE "${table}" ADD COLUMN ${column.definition}`);
    }
  }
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

async function migrateSchema(pgMode: boolean): Promise<void> {
  for (const [table, columns] of Object.entries(migrationColumns)) {
    if (pgMode) {
      for (const column of columns) {
        await pg().query(`ALTER TABLE "${table}" ADD COLUMN IF NOT EXISTS ${column.definition}`);
      }
    } else {
      await ensureLibsqlColumns(table, columns);
    }
  }
}

// Une seule fois : les comptes clients déjà créés sans adresse restent sur l'ancienne (Railway).
// Ensuite, seul l'administrateur change l'adresse d'un compte.
async function keepOldAccountsOnOldServer(): Promise<void> {
  const name = "old-accounts-on-railway";
  await q(`CREATE TABLE IF NOT EXISTS app_migrations (name TEXT PRIMARY KEY)`);
  if ((await q(`SELECT 1 AS ok FROM app_migrations WHERE name = ?`, [name])).length) return;
  await tx([
    { text: `UPDATE users SET server_url = ? WHERE role = 'client' AND server_url IS NULL`, args: [OLD_SERVER_URL] },
    { text: `INSERT INTO app_migrations (name) VALUES (?) ON CONFLICT DO NOTHING`, args: [name] },
  ]);
}

export function ensureDb(): Promise<void> {
  if (!g.__snotInit) {
    g.__snotInit = (async () => {
      const pgMode = isPg();
      const stmts = ddl(pgMode);
      if (pgMode) {
        await pg().query(stmts.join(";\n"));
        await migratePg();
      } else {
        await libsql().executeMultiple(stmts.join(";\n"));
      }
      await migrateSchema(pgMode);
      await keepOldAccountsOnOldServer();
      await q(`CREATE INDEX IF NOT EXISTS idx_xtream_list ON xtream_items (playlist_id, kind, name)`);
      await q(`CREATE INDEX IF NOT EXISTS idx_xtream_group ON xtream_items (playlist_id, kind, "group")`);
      await q(`CREATE INDEX IF NOT EXISTS idx_channels_group ON playlist_channels (playlist_id, "group")`);
      await q(`CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions (user_id)`);
      await q(`UPDATE app_tokens SET revoked_at = ?
        WHERE token_hash IN (
          SELECT token_hash FROM (
            SELECT token_hash, ROW_NUMBER() OVER (
              PARTITION BY user_id ORDER BY created_at DESC, token_hash DESC
            ) AS position FROM app_tokens WHERE revoked_at IS NULL
          ) active_tokens WHERE position > 1
        )`, [new Date().toISOString()]);
      await q(`CREATE UNIQUE INDEX IF NOT EXISTS idx_app_tokens_one_active_per_user
        ON app_tokens (user_id) WHERE revoked_at IS NULL`);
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
// Chaque adresse a ses playlists (address vide = les deux). Les valeurs viennent
// de la liste fixe SERVERS, jamais de la requête : pas d'injection possible.
async function addressFilter(): Promise<string> {
  if (SINGLE_ADDRESS) return ""; // une seule adresse ouverte : toutes les playlists y sont visibles
  try {
    const h = await headers();
    const host = (h.get("x-forwarded-host") ?? h.get("host") ?? "").split(",")[0].trim().toLowerCase();
    const server = SERVERS.find((s) => new URL(s.url).host === host);
    return server ? ` AND (p.address IS NULL OR p.address = '${server.url}')` : "";
  } catch {
    return ""; // hors requête HTTP
  }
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
  vlc_token?: string | null;
}
export interface SessionRow { jti: string; user_id: number; device: string | null; ip: string | null; created_at: string; revoked: number; }
export interface PlaylistRow { id: number; name: string; type: string; url: string | null; server: string | null; username: string | null; password: string | null; raw: string | null; active: number; created_at: string; }
export interface ChannelGroup {
  id: number;
  name: string;
  channels: string[];
  createdBy: number;
  createdAt: string;
}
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
export async function getUserByMac(mac: string): Promise<UserRow | null> {
  await ensureDb();
  return ((await q(`SELECT * FROM users WHERE mac = ?`, [mac]))[0] as UserRow) ?? null;
}
export async function getActiveAppTokenUser(tokenHash: string): Promise<{ id: number; role: "admin" | "client" } | null> {
  await ensureDb();
  const row = (await q(
    `SELECT t.user_id, t.expires_at, u.role, u.expires_at AS user_expires_at
     FROM app_tokens t JOIN users u ON u.id = t.user_id
     WHERE t.token_hash = ? AND t.revoked_at IS NULL`,
    [tokenHash]
  ))[0];
  if (!row) return null;
  const tokenExpiry = new Date(row.expires_at).getTime();
  if (!Number.isFinite(tokenExpiry) || tokenExpiry <= Date.now()) return null;
  if (row.role === "client" && row.user_expires_at) {
    const userExpiry = new Date(row.user_expires_at).getTime();
    if (!Number.isFinite(userExpiry) || userExpiry <= Date.now()) return null;
  }
  return { id: Number(row.user_id), role: row.role as "admin" | "client" };
}
export async function revokeAppToken(tokenHash: string): Promise<void> {
  await ensureDb();
  await q(`UPDATE app_tokens SET revoked_at = ? WHERE token_hash = ? AND revoked_at IS NULL`, [
    new Date().toISOString(),
    tokenHash,
  ]);
}
export async function getUserById(id: number): Promise<UserRow | null> {
  await ensureDb();
  return ((await q(`SELECT * FROM users WHERE id = ?`, [id]))[0] as UserRow) ?? null;
}
export async function createUser(phone: string, passwordHash: string, role: "admin" | "client", name?: string, email?: string, mac?: string): Promise<UserRow> {
  await ensureDb();
  await q(`INSERT INTO users (phone, mac, password_hash, role, name, email) VALUES (?, ?, ?, ?, ?, ?)`, [phone || null, mac || null, passwordHash, role, name || null, email || null]);
  // Nouveau compte client : nouvelle adresse (VPS, port 3000).
  if (role === "client" && phone) await q(`UPDATE users SET server_url = ? WHERE phone = ?`, [NEW_SERVER_URL, phone]);
  const r = mac ? await q(`SELECT * FROM users WHERE mac = ?`, [mac]) : await q(`SELECT * FROM users WHERE phone = ?`, [phone]);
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

export async function getClientMaxChannels(clientId: number): Promise<number> {
  await ensureDb();
  const r = await q(`SELECT nb_chaines_max FROM subscriptions WHERE user_id = ? AND statut = 'actif' ORDER BY id DESC LIMIT 1`, [clientId]);
  return Number(r[0]?.nb_chaines_max ?? 20000);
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
export async function updateUserPasswordAndRevokeLogins(id: number, hash: string): Promise<void> {
  await ensureDb();
  const timestamp = new Date().toISOString();
  await tx([
    { text: `UPDATE users SET password_hash = ?, vlc_token = NULL WHERE id = ?`, args: [hash, id] },
    { text: `UPDATE sessions SET revoked = 1 WHERE user_id = ?`, args: [id] },
    { text: `UPDATE app_tokens SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL`, args: [timestamp, id] },
  ]);
}
export async function deleteUser(id: number): Promise<void> {
  await ensureDb();
  await tx([
    { text: `DELETE FROM app_tokens WHERE user_id = ?`, args: [id] },
    { text: `DELETE FROM client_channels WHERE client_id = ?`, args: [id] },
    { text: `DELETE FROM sessions WHERE user_id = ?`, args: [id] },
    { text: `DELETE FROM users WHERE id = ?`, args: [id] },
  ]);
}
export async function revokeClientLogins(userId: number, exceptJti: string | null = null): Promise<void> {
  await ensureDb();
  const timestamp = new Date().toISOString();
  const sessionUpdate = exceptJti
    ? { text: `UPDATE sessions SET revoked = 1 WHERE user_id = ? AND jti <> ?`, args: [userId, exceptJti] }
    : { text: `UPDATE sessions SET revoked = 1 WHERE user_id = ?`, args: [userId] };
  await tx([
    sessionUpdate,
    { text: `UPDATE app_tokens SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL`, args: [timestamp, userId] },
    { text: `UPDATE users SET vlc_token = NULL WHERE id = ?`, args: [userId] },
  ]);
}

export async function createClientWebSession(
  jti: string,
  userId: number,
  device: string | null,
  ip: string | null
): Promise<void> {
  await ensureDb();
  if (isPg()) {
    const client = await pg().connect();
    try {
      await client.query("BEGIN");
      const user = await client.query(`SELECT role FROM users WHERE id = $1 FOR UPDATE`, [userId]);
      if (!user.rows[0]) throw new Error("Compte introuvable.");
      if (user.rows[0].role === "client") {
        await client.query(`UPDATE sessions SET revoked = 1 WHERE user_id = $1`, [userId]);
        await client.query(
          `UPDATE app_tokens SET revoked_at = $1 WHERE user_id = $2 AND revoked_at IS NULL`,
          [new Date().toISOString(), userId]
        );
        await client.query(`UPDATE users SET vlc_token = NULL WHERE id = $1`, [userId]);
      }
      await client.query(
        `INSERT INTO sessions (jti, user_id, device, ip, revoked) VALUES ($1, $2, $3, $4, 0)`,
        [jti, userId, device, ip]
      );
      await client.query("COMMIT");
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
    return;
  }

  const transaction = await libsql().transaction("write");
  try {
    const user = await transaction.execute({ sql: `SELECT role FROM users WHERE id = ?`, args: [userId] });
    if (!user.rows[0]) throw new Error("Compte introuvable.");
    if (user.rows[0].role === "client") {
      await transaction.execute({ sql: `UPDATE sessions SET revoked = 1 WHERE user_id = ?`, args: [userId] });
      await transaction.execute({
        sql: `UPDATE app_tokens SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL`,
        args: [new Date().toISOString(), userId],
      });
      await transaction.execute({ sql: `UPDATE users SET vlc_token = NULL WHERE id = ?`, args: [userId] });
    }
    await transaction.execute({
      sql: `INSERT INTO sessions (jti, user_id, device, ip, revoked) VALUES (?, ?, ?, ?, 0)`,
      args: [jti, userId, device, ip],
    });
    await transaction.commit();
  } catch (error) {
    await transaction.rollback();
    throw error;
  } finally {
    transaction.close();
  }
}

/** Remplace le jeton actif (un seul par utilisateur) sans toucher aux sessions web. */
export async function replaceAppToken(
  tokenHash: string,
  userId: number,
  deviceId: string,
  deviceName: string,
  expiresAt: string
): Promise<void> {
  await ensureDb();
  await tx([
    // Verrouille la ligne utilisateur (Postgres) contre deux connexions simultanées.
    { text: `UPDATE users SET id = id WHERE id = ?`, args: [userId] },
    { text: `UPDATE app_tokens SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL`, args: [new Date().toISOString(), userId] },
    {
      text: `INSERT INTO app_tokens (user_id, device_id, device_name, token_hash, expires_at) VALUES (?, ?, ?, ?, ?)`,
      args: [userId, deviceId, deviceName, tokenHash, expiresAt],
    },
  ]);
}

export async function issueAppToken(
  tokenHash: string,
  userId: number,
  role: "admin" | "client",
  expectedPasswordHash: string,
  deviceId: string,
  deviceName: string,
  expiresAt: string
): Promise<void> {
  await ensureDb();
  if (isPg()) {
    const client = await pg().connect();
    try {
      await client.query("BEGIN");
      const user = await client.query(`SELECT role, password_hash FROM users WHERE id = $1 FOR UPDATE`, [userId]);
      if (!user.rows[0] || user.rows[0].role !== role || user.rows[0].password_hash !== expectedPasswordHash) {
        throw new Error("Compte modifié ou supprimé.");
      }
      await client.query(
        `UPDATE app_tokens SET revoked_at = $1 WHERE user_id = $2 AND revoked_at IS NULL`,
        [new Date().toISOString(), userId]
      );
      if (role === "client") {
        await client.query(`UPDATE sessions SET revoked = 1 WHERE user_id = $1`, [userId]);
        await client.query(`UPDATE users SET vlc_token = NULL WHERE id = $1`, [userId]);
      }
      await client.query(
        `INSERT INTO app_tokens (user_id, device_id, device_name, token_hash, expires_at) VALUES ($1, $2, $3, $4, $5)`,
        [userId, deviceId, deviceName, tokenHash, expiresAt]
      );
      await client.query("COMMIT");
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
    return;
  }

  const transaction = await libsql().transaction("write");
  try {
    const user = await transaction.execute({ sql: `SELECT role, password_hash FROM users WHERE id = ?`, args: [userId] });
    if (!user.rows[0] || user.rows[0].role !== role || user.rows[0].password_hash !== expectedPasswordHash) {
      throw new Error("Compte modifié ou supprimé.");
    }
    await transaction.execute({
      sql: `UPDATE app_tokens SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL`,
      args: [new Date().toISOString(), userId],
    });
    if (role === "client") {
      await transaction.execute({ sql: `UPDATE sessions SET revoked = 1 WHERE user_id = ?`, args: [userId] });
      await transaction.execute({ sql: `UPDATE users SET vlc_token = NULL WHERE id = ?`, args: [userId] });
    }
    await transaction.execute({
      sql: `INSERT INTO app_tokens (user_id, device_id, device_name, token_hash, expires_at) VALUES (?, ?, ?, ?, ?)`,
      args: [userId, deviceId, deviceName, tokenHash, expiresAt],
    });
    await transaction.commit();
  } catch (error) {
    await transaction.rollback();
    throw error;
  } finally {
    transaction.close();
  }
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
    SELECT p.id, p.name, p.type, p.url, p.server, p.address, p.active, p.created_at,
      (SELECT COUNT(*) FROM playlist_channels c WHERE c.playlist_id = p.id) AS channel_count,
      (SELECT COUNT(*) FROM xtream_items x WHERE x.playlist_id = p.id AND x.kind = 'movie') AS movie_count,
      (SELECT COUNT(*) FROM xtream_items x WHERE x.playlist_id = p.id AND x.kind = 'series') AS series_count
    FROM playlists p ORDER BY p.id DESC`);
  return r.map((x) => ({
    id: Number(x.id), name: x.name as string, type: x.type as string, url: x.url as string | null, server: x.server as string | null,
    address: (x.address as string) || null, active: Number(x.active) !== 0, createdAt: iso(x.created_at),
    channelCount: Number(x.channel_count), movieCount: Number(x.movie_count), seriesCount: Number(x.series_count),
  }));
}
export async function getPlaylist(id: number): Promise<PlaylistRow | null> {
  await ensureDb();
  return ((await q(`SELECT * FROM playlists WHERE id = ?`, [id]))[0] as PlaylistRow) ?? null;
}
export async function setPlaylistAddress(id: number, address: string | null): Promise<void> {
  await ensureDb();
  await q(`UPDATE playlists SET address = ? WHERE id = ?`, [address, id]);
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
export async function getClientServerUrl(clientId: number): Promise<string | null> {
  if (SINGLE_ADDRESS) return SERVERS[0].url; // l'adresse enregistrée est conservée pour une réouverture
  await ensureDb();
  const r = await q(`SELECT server_url FROM users WHERE id = ?`, [clientId]);
  return (r[0]?.server_url as string) || null;
}
export async function setClientServerUrl(clientId: number, url: string | null): Promise<void> {
  await ensureDb();
  await q(`UPDATE users SET server_url = ? WHERE id = ? AND role = 'client'`, [url, clientId]);
}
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

export async function listSavedChannelGroups(): Promise<ChannelGroup[]> {
  await ensureDb();
  const [groups, channels] = await Promise.all([
    q(`SELECT id, name, created_by, created_at FROM channel_groups ORDER BY name, id`),
    q(`SELECT group_id, channel_url FROM channel_group_channels ORDER BY group_id, channel_url`),
  ]);
  const channelsByGroup = new Map<number, string[]>();
  for (const row of channels) {
    const id = Number(row.group_id);
    const urls = channelsByGroup.get(id) ?? [];
    urls.push(String(row.channel_url));
    channelsByGroup.set(id, urls);
  }
  return groups.map((row) => ({
    id: Number(row.id),
    name: String(row.name),
    channels: channelsByGroup.get(Number(row.id)) ?? [],
    createdBy: Number(row.created_by),
    createdAt: iso(row.created_at),
  }));
}

export async function createSavedChannelGroup(name: string, channels: string[], createdBy: number): Promise<number> {
  await ensureDb();
  const result = await q(
    `INSERT INTO channel_groups (name, created_by) VALUES (?, ?) RETURNING id`,
    [name, createdBy]
  );
  const id = Number(result[0]?.id);
  if (!Number.isSafeInteger(id) || id < 1) throw new Error("Création du programme impossible.");
  const stmts: Stmt[] = [];
  for (const part of chunk([...new Set(channels)], 300)) {
    stmts.push({
      text: `INSERT INTO channel_group_channels (group_id, channel_url) VALUES ${part.map(() => "(?, ?)").join(", ")}`,
      args: part.flatMap((url) => [id, url]),
    });
  }
  await tx(stmts);
  return id;
}

export async function updateSavedChannelGroup(id: number, name: string, channels: string[]): Promise<boolean> {
  await ensureDb();
  const existing = await q(`SELECT id FROM channel_groups WHERE id = ?`, [id]);
  if (!existing.length) return false;
  const stmts: Stmt[] = [
    { text: `UPDATE channel_groups SET name = ? WHERE id = ?`, args: [name, id] },
    { text: `DELETE FROM channel_group_channels WHERE group_id = ?`, args: [id] },
  ];
  for (const part of chunk([...new Set(channels)], 300)) {
    stmts.push({
      text: `INSERT INTO channel_group_channels (group_id, channel_url) VALUES ${part.map(() => "(?, ?)").join(", ")}`,
      args: part.flatMap((url) => [id, url]),
    });
  }
  await tx(stmts);
  return true;
}

export async function deleteSavedChannelGroup(id: number): Promise<boolean> {
  await ensureDb();
  const existing = await q(`SELECT id FROM channel_groups WHERE id = ?`, [id]);
  if (!existing.length) return false;
  await tx([
    { text: `DELETE FROM channel_group_channels WHERE group_id = ?`, args: [id] },
    { text: `DELETE FROM channel_groups WHERE id = ?`, args: [id] },
  ]);
  return true;
}

// ── Favoris Client (Persistance Serveur & Synchronisation) ─────────────────────
export async function getClientFavoriteUrls(clientId: number): Promise<{ isCustomized: boolean; urls: string[] }> {
  await ensureDb();
  const userRow = (await q(`SELECT favorites_customized FROM users WHERE id = ?`, [clientId]))[0];
  const isCustomized = Number(userRow?.favorites_customized ?? 0) !== 0;

  if (!isCustomized) {
    // Tant que non personnalisé : toutes les chaînes autorisées par l'admin sont automatiquement favoris
    const urls = await getClientChannelUrls(clientId);
    return { isCustomized: false, urls };
  }

  // Si personnalisé : intersection stricte entre les favoris choisis et les chaînes toujours autorisées
  const rows = await q(
    `SELECT cf.channel_url FROM client_favorites cf
     JOIN client_channels cc ON cc.client_id = cf.client_id AND cc.channel_url = cf.channel_url
     WHERE cf.client_id = ?`,
    [clientId]
  );
  return { isCustomized: true, urls: rows.map((x) => x.channel_url as string) };
}

export async function getClientFavoriteIds(clientId: number): Promise<string[]> {
  const favorites = new Set((await getClientFavoriteUrls(clientId)).urls);
  return filterAllowedChannels(await visibleChannels(clientId), favorites).map((c) => c.id);
}

export async function toggleClientFavorite(clientId: number, channelUrl: string): Promise<{ isCustomized: boolean; isFav: boolean; urls: string[] }> {
  await ensureDb();
  // Sécurité 403 : Vérifier que la chaîne est bien assignée au client
  if (!(await isChannelAllowedForClient(clientId, channelUrl))) {
    throw new Error("Chaîne non autorisée pour ce client");
  }

  const assigned = await getClientChannelUrls(clientId);
  const channel = (await visibleChannels(clientId)).find((c) => c.fallbackUrls?.includes(channelUrl));
  // Les favoris portent sur les adresses attribuées au client, quelle que soit la version affichée.
  const targets = assigned.filter((u) => u === channelUrl || channel?.fallbackUrls?.includes(u));

  const userRow = (await q(`SELECT favorites_customized FROM users WHERE id = ?`, [clientId]))[0];
  if (Number(userRow?.favorites_customized ?? 0) === 0) {
    // Premier basculement : figer l'état actuel complet dans client_favorites et marquer la personnalisation
    const stmts: Stmt[] = [{ text: `UPDATE users SET favorites_customized = 1 WHERE id = ?`, args: [clientId] }];
    for (const part of chunk(assigned, 300)) {
      stmts.push({
        text: `INSERT INTO client_favorites (client_id, channel_url) VALUES ${part.map(() => "(?, ?)").join(", ")} ON CONFLICT DO NOTHING`,
        args: part.flatMap((u) => [clientId, u]),
      });
    }
    await tx(stmts);
  }

  const current = new Set((await getClientFavoriteUrls(clientId)).urls);
  const isFav = !targets.some((u) => current.has(u));
  for (const u of targets) {
    if (isFav) await q(`INSERT INTO client_favorites (client_id, channel_url) VALUES (?, ?) ON CONFLICT DO NOTHING`, [clientId, u]);
    else await q(`DELETE FROM client_favorites WHERE client_id = ? AND channel_url = ?`, [clientId, u]);
  }

  return { isCustomized: true, isFav, urls: (await getClientFavoriteUrls(clientId)).urls };
}

// Premier plan : chaînes africaines, puis foot en français (règles + dossiers remplis par l'IA).
async function byPriority<T extends { name: string; group?: string; url: string; fallbackUrls?: string[] }>(channels: T[]): Promise<T[]> {
  const rows = await q(
    `SELECT g.name, c.channel_url FROM channel_groups g JOIN channel_group_channels c ON c.group_id = g.id WHERE g.name IN (?, ?)`,
    [AFRICA_FOLDER, FOOT_FOLDER]);
  const african = new Set(rows.filter((r) => r.name === AFRICA_FOLDER).map((r) => String(r.channel_url)));
  const foot = new Set(rows.filter((r) => r.name === FOOT_FOLDER).map((r) => String(r.channel_url)));
  const rank = (c: T) => {
    const urls = [c.url, ...(c.fallbackUrls ?? [])];
    if (isAfrican(c.name, c.group) || urls.some((u) => african.has(u))) return 0;
    if (isFrenchFootball(c.name, c.group) || urls.some((u) => foot.has(u))) return 1;
    return 2;
  };
  return channels.map((c) => ({ c, r: rank(c) })).sort((a, b) => a.r - b.r).map((x) => x.c);
}

// ── Santé des flux ───────────────────────────────────────────────────────────
export async function getChannelHealth(): Promise<Map<string, number>> {
  await ensureDb();
  return new Map((await q(`SELECT url, score FROM channel_health`)).map((r) => [String(r.url), Number(r.score)]));
}
export async function saveChannelHealth(url: string, score: number): Promise<void> {
  await q(`INSERT INTO channel_health (url, score, checked_at) VALUES (?, ?, ?)
    ON CONFLICT (url) DO UPDATE SET score = excluded.score, checked_at = excluded.checked_at`, [url, score, new Date().toISOString()]);
}
/** Versions en double jamais testées, ou testées il y a plus de 6 heures. */
export async function listUrlsToCheck(): Promise<string[]> {
  await ensureDb();
  const fresh = new Set((await q(`SELECT url FROM channel_health WHERE checked_at > ?`,
    [new Date(Date.now() - 6 * 3600_000).toISOString()])).map((r) => String(r.url)));
  const urls = (await listUniqueChannels()).filter((c) => (c.fallbackUrls?.length ?? 0) > 1).flatMap((c) => c.fallbackUrls!);
  return urls.filter((u) => !fresh.has(u));
}

/** Catalogue sans doublons ; byAddress limite aux playlists de l'adresse utilisée. */
export async function listUniqueChannels(byAddress = false): Promise<Channel[]> {
  await ensureDb();
  const filter = byAddress ? await addressFilter() : "";
  const hit = catalogCache.get(filter);
  if (hit && Date.now() - hit.at < CATALOG_TTL_MS) return hit.data;
  const data = buildUniqueChannels(filter);
  catalogCache.set(filter, { at: Date.now(), data });
  data.catch(() => catalogCache.delete(filter));
  return data;
}

async function buildUniqueChannels(filter: string): Promise<Channel[]> {
  const rows = await q(
    `SELECT pc.playlist_id, pc.idx, pc.name, pc.logo, pc."group" AS grp, pc.url, p.address
     FROM playlist_channels pc JOIN playlists p ON p.id = pc.playlist_id
     WHERE p.active = 1${filter} ORDER BY pc.playlist_id, pc.idx`);
  const all = rows.map((x) => ({ id: `${x.playlist_id}::${x.idx}`, name: x.name as string, logo: (x.logo as string) || undefined, group: (x.grp as string) || undefined, url: x.url as string, address: SINGLE_ADDRESS ? null : (x.address as string) || null }));
  return byPriority(sortChannels(deduplicateAndPrioritizeChannels(all, await getChannelHealth())));
}

/** Remplace chaque adresse par celle de la version retenue (dossiers, sélections). */
export async function canonicalUrls(urls: string[], channels?: Channel[]): Promise<string[]> {
  const best = new Map<string, string>();
  for (const c of channels ?? await listUniqueChannels()) for (const u of c.fallbackUrls ?? [c.url]) best.set(u, c.url);
  return [...new Set(urls.map((u) => best.get(u) ?? u))];
}

// ── Catalogue paginé ─────────────────────────────────────────────────────────
export interface CatalogQuery { clientId?: number | null; q?: string; group?: string; limit: number; offset: number; }

// Un client autorisé pour une version d'une chaîne reçoit la meilleure version de cette chaîne.
async function visibleChannels(clientId?: number | null): Promise<Channel[]> {
  const channels = await listUniqueChannels(Boolean(clientId));
  if (!clientId) return channels;
  const allowed = new Set(await getClientChannelUrls(clientId));
  return filterAllowedChannels(channels, allowed);
}

export async function queryChannelsPage(o: CatalogQuery) {
  let list = await visibleChannels(o.clientId);
  const search = o.q?.toLowerCase();
  if (search) list = list.filter((c) => c.names?.some((n) => n.toLowerCase().includes(search)));
  if (o.group) list = list.filter((c) => c.groups?.includes(o.group!));
  return {
    total: list.length,
    items: list.slice(o.offset, o.offset + o.limit).map((c) => ({ id: c.id, name: c.name, logo: c.logo, group: c.group })),
  };
}
export async function listChannelGroups(clientId?: number | null): Promise<string[]> {
  return [...new Set((await visibleChannels(clientId)).flatMap((c) => c.groups ?? []))].sort();
}
/** Toutes les versions d'une chaîne visible : la retenue d'abord, puis les autres par santé. */
export async function channelVersions(clientId: number | null, id: string): Promise<string[]> {
  const channel = (await visibleChannels(clientId)).find((c) => c.ids?.includes(id));
  if (!channel) return [];
  const health = await getChannelHealth();
  const others = (channel.fallbackUrls ?? []).filter((u) => u !== channel.url)
    .sort((a, b) => (health.get(b) ?? 1.5) - (health.get(a) ?? 1.5));
  return [channel.url, ...others];
}
/** Chaîne précédente / suivante dans le même ordre que la liste (pour le zapping). */
export async function neighborChannels(clientId: number | null, playlistId: number, idx: number) {
  const list = await visibleChannels(clientId);
  const position = list.findIndex((c) => c.ids?.includes(`${playlistId}::${idx}`));
  if (position < 0) return { prev: null, next: null };
  return { prev: list[position - 1]?.id ?? null, next: list[position + 1]?.id ?? null };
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
  const r = await q(`SELECT 1 AS ok FROM client_channels WHERE client_id = ? AND channel_url = ?`, [clientId, url]);
  if (r.length > 0) return true;
  // Autre version d'une chaîne autorisée.
  return (await visibleChannels(clientId)).some((c) => c.fallbackUrls?.includes(url));
}
export async function activeLiveChannelUrl(url: string): Promise<string | null> {
  await ensureDb();
  const candidates = new Set([url]);
  if (/\.m3u8(?=\?|$)/i.test(url)) {
    candidates.add(url.replace(/\.m3u8(?=\?|$)/i, ".ts"));
    candidates.add(url.replace(/\.m3u8(?=\?|$)/i, ""));
  } else if (/\.ts(?=\?|$)/i.test(url)) {
    candidates.add(url.replace(/\.ts(?=\?|$)/i, ".m3u8"));
  }
  const values = [...candidates];
  const rows = await q(
    `SELECT pc.url FROM playlist_channels pc JOIN playlists p ON p.id = pc.playlist_id
     WHERE p.active = 1${await addressFilter()} AND pc.url IN (${values.map(() => "?").join(", ")}) LIMIT 1`,
    values
  );
  return rows[0] ? String(rows[0].url) : null;
}
export async function listAllChannelsFlat() {
  await ensureDb();
  const rows = await q(
    `SELECT pc.playlist_id, pc.idx, pc.name, pc.logo, pc."group" AS grp, pc.url, p.address
     FROM playlist_channels pc JOIN playlists p ON p.id = pc.playlist_id WHERE p.active = 1 ORDER BY pc.playlist_id, pc.idx`);
  return byPriority(rows.map((x) => ({ id: `${x.playlist_id}::${x.idx}`, name: x.name as string, logo: (x.logo as string) || undefined, group: (x.grp as string) || undefined, url: x.url as string, address: SINGLE_ADDRESS ? null : (x.address as string) || null })));
}

export async function queryXtreamPage(kind: "movie" | "series", o: { q?: string; group?: string; limit: number; offset: number }) {
  await ensureDb();
  let where = `WHERE p.active = 1${await addressFilter()} AND x.kind = ?`;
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
     WHERE p.active = 1${await addressFilter()} AND x.kind = ? AND x."group" IS NOT NULL AND x."group" <> '' ORDER BY grp`, [kind]);
  return rows.map((x) => x.grp as string);
}
export async function getXtreamItemWithPlaylist(kind: "movie" | "series", playlistId: number | null, itemId: string) {
  await ensureDb();
  const r = await q(
    `SELECT x.playlist_id, x.item_id, x.name, x.logo, x.ext, x.year, p.server, p.username, p.password
     FROM xtream_items x JOIN playlists p ON p.id = x.playlist_id
     WHERE p.active = 1${await addressFilter()} AND x.kind = ? AND x.item_id = ? ${playlistId ? "AND x.playlist_id = ?" : ""} LIMIT 1`,
    playlistId ? [kind, itemId, playlistId] : [kind, itemId]);
  return (r[0] as { playlist_id: number; item_id: string; name: string; logo: string | null; ext: string | null; year: string | null; server: string; username: string; password: string }) ?? null;
}
export async function catalogCounts(): Promise<{ channels: number; movies: number; series: number }> {
  await ensureDb();
  const [c, m, s] = await Promise.all([
    q(`SELECT COUNT(*) AS n FROM playlist_channels pc JOIN playlists p ON p.id = pc.playlist_id WHERE p.active = 1${await addressFilter()}`),
    q(`SELECT COUNT(*) AS n FROM xtream_items x JOIN playlists p ON p.id = x.playlist_id WHERE p.active = 1${await addressFilter()} AND x.kind = 'movie'`),
    q(`SELECT COUNT(*) AS n FROM xtream_items x JOIN playlists p ON p.id = x.playlist_id WHERE p.active = 1${await addressFilter()} AND x.kind = 'series'`),
  ]);
  return { channels: Number(c[0]?.n ?? 0), movies: Number(m[0]?.n ?? 0), series: Number(s[0]?.n ?? 0) };
}
