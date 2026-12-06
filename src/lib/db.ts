import { Pool } from "pg";

let pgPool: Pool | null = null;

function connectionUrl(): string {
  const dbUrl = process.env.DATABASE_URL;
  if (dbUrl && !dbUrl.includes("@host:")) return dbUrl;

  const pgUrl = process.env.POSTGRES_URL;
  if (pgUrl && !pgUrl.includes("@host:")) return pgUrl;

  return dbUrl || pgUrl || "";
}

function getPgPool(): Pool {
  if (!pgPool) {
    const connectionString = connectionUrl();
    if (!connectionString) {
      throw new Error("Base de données non configurée : définissez POSTGRES_URL (ou DATABASE_URL) dans les variables d'environnement.");
    }
    const isLocal = /@(localhost|127\.0\.0\.1)(:|\/)/.test(connectionString);
    pgPool = new Pool({
      // sslmode est géré ici : on le retire de l'URL pour éviter un conflit avec l'option ssl ci-dessous
      connectionString: connectionString.replace(/([?&])sslmode=[^&]*&?/, "$1").replace(/[?&]$/, ""),
      ssl: isLocal ? undefined : { rejectUnauthorized: false },
      max: 5,
      connectionTimeoutMillis: 10000,
    });
  }
  return pgPool;
}

export async function sql(strings: TemplateStringsArray, ...values: any[]): Promise<{ rows: any[] }> {
  let text = strings[0];
  for (let i = 1; i < strings.length; i++) {
    text += `$${i}` + strings[i];
  }
  return getPgPool().query(text, values);
}

async function inTx(fn: (q: (text: string, values: any[]) => Promise<unknown>) => Promise<void>): Promise<void> {
  const client = await getPgPool().connect();
  try {
    await client.query("BEGIN");
    await fn((t, v) => client.query(t, v));
    await client.query("COMMIT");
  } catch (e) {
    await client.query("ROLLBACK").catch(() => {});
    throw e;
  } finally {
    client.release();
  }
}
const CHUNK = 2000; // insertion par paquets : des milliers de lignes d'un coup, au lieu d'une requête par ligne

let initPromise: Promise<void> | null = null;
export function ensureDb(): Promise<void> {
  if (!initPromise) {
    initPromise = (async () => {
      await sql`CREATE TABLE IF NOT EXISTS users (
        id SERIAL PRIMARY KEY,
        phone TEXT UNIQUE NOT NULL,
        password_hash TEXT NOT NULL,
        role TEXT NOT NULL DEFAULT 'client',
        created_at TIMESTAMPTZ NOT NULL DEFAULT now()
      )`;
      await sql`CREATE TABLE IF NOT EXISTS sessions (
        jti TEXT PRIMARY KEY,
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        device TEXT,
        ip TEXT,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        revoked BOOLEAN NOT NULL DEFAULT false
      )`;
      await sql`CREATE TABLE IF NOT EXISTS playlists (
        id SERIAL PRIMARY KEY,
        name TEXT NOT NULL,
        type TEXT NOT NULL,              -- 'api' (Xtream) | 'url' (M3U) | 'text'
        url TEXT,
        server TEXT, username TEXT, password TEXT,
        raw TEXT,
        active BOOLEAN NOT NULL DEFAULT true,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now()
      )`;
      await sql`CREATE TABLE IF NOT EXISTS playlist_channels (
        playlist_id INTEGER NOT NULL REFERENCES playlists(id) ON DELETE CASCADE,
        idx INTEGER NOT NULL,
        name TEXT NOT NULL,
        logo TEXT,
        "group" TEXT,
        url TEXT NOT NULL,
        PRIMARY KEY (playlist_id, idx)
      )`;
      await sql`CREATE TABLE IF NOT EXISTS xtream_items (
        playlist_id INTEGER NOT NULL REFERENCES playlists(id) ON DELETE CASCADE,
        kind TEXT NOT NULL,              -- 'movie' | 'series'
        item_id TEXT NOT NULL,
        name TEXT NOT NULL,
        logo TEXT,
        "group" TEXT,
        ext TEXT,
        year TEXT,
        data JSONB,
        PRIMARY KEY (playlist_id, kind, item_id)
      )`;
      await sql`CREATE TABLE IF NOT EXISTS client_channels (
        client_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        channel_url TEXT NOT NULL,
        PRIMARY KEY (client_id, channel_url)
      )`;
    })().catch((e) => {
      initPromise = null; // une erreur temporaire ne doit pas bloquer l'appli jusqu'au prochain redémarrage
      throw e;
    });
  }
  return initPromise;
}

export interface UserRow { id: number; phone: string; password_hash: string; role: "admin" | "client"; created_at: string; }
export interface SessionRow { jti: string; user_id: number; device: string | null; ip: string | null; created_at: string; revoked: boolean; }
export interface PlaylistRow { id: number; name: string; type: string; url: string | null; server: string | null; username: string | null; password: string | null; raw: string | null; active: boolean; created_at: string; }
export interface ClientRow { id: number; phone: string; created_at: string; channel_count: number; }

export async function countUsers(): Promise<number> {
  await ensureDb();
  const r = await sql`SELECT COUNT(*)::int AS n FROM users`;
  return r.rows[0].n as number;
}
export async function getUserByPhone(phone: string): Promise<UserRow | null> {
  await ensureDb();
  const r = await sql`SELECT * FROM users WHERE phone = ${phone}`;
  return (r.rows[0] as UserRow) ?? null;
}
export async function getUserById(id: number): Promise<UserRow | null> {
  if (!Number.isInteger(id)) return null;
  await ensureDb();
  const r = await sql`SELECT * FROM users WHERE id = ${id}`;
  return (r.rows[0] as UserRow) ?? null;
}
export async function createUser(phone: string, passwordHash: string, role: "admin" | "client"): Promise<UserRow> {
  await ensureDb();
  const r = await sql`INSERT INTO users (phone, password_hash, role) VALUES (${phone}, ${passwordHash}, ${role}) RETURNING *`;
  return r.rows[0] as UserRow;
}
export async function listClients(): Promise<ClientRow[]> {
  await ensureDb();
  const r = await sql`
    SELECT u.id, u.phone, u.created_at, COUNT(cc.channel_url)::int AS channel_count
    FROM users u LEFT JOIN client_channels cc ON cc.client_id = u.id
    WHERE u.role = 'client' GROUP BY u.id ORDER BY u.created_at DESC`;
  return r.rows as ClientRow[];
}
export async function updateUserPassword(id: number, hash: string): Promise<void> {
  await ensureDb();
  await sql`UPDATE users SET password_hash = ${hash} WHERE id = ${id}`;
}
export async function deleteUser(id: number): Promise<void> {
  await ensureDb();
  await sql`DELETE FROM users WHERE id = ${id} AND role = 'client'`;
}

export async function createSession(jti: string, userId: number, device: string | null, ip: string | null): Promise<void> {
  await ensureDb();
  await sql`INSERT INTO sessions (jti, user_id, device, ip) VALUES (${jti}, ${userId}, ${device}, ${ip})`;
}
export async function isSessionRevoked(jti: string): Promise<boolean> {
  await ensureDb();
  const r = await sql`SELECT revoked FROM sessions WHERE jti = ${jti}`;
  if (r.rows.length === 0) return true;
  return r.rows[0].revoked as boolean;
}
export async function revokeSession(jti: string): Promise<void> {
  await ensureDb();
  await sql`UPDATE sessions SET revoked = true WHERE jti = ${jti}`;
}
export async function revokeUserSession(userId: number, jti: string): Promise<void> {
  await ensureDb();
  await sql`UPDATE sessions SET revoked = true WHERE jti = ${jti} AND user_id = ${userId}`;
}
export async function revokeOtherSessions(userId: number, exceptJti: string | null): Promise<void> {
  await ensureDb();
  if (exceptJti) await sql`UPDATE sessions SET revoked = true WHERE user_id = ${userId} AND jti <> ${exceptJti}`;
  else await sql`UPDATE sessions SET revoked = true WHERE user_id = ${userId}`;
}
export async function listSessions(userId: number): Promise<SessionRow[]> {
  await ensureDb();
  const r = await sql`SELECT * FROM sessions WHERE user_id = ${userId} ORDER BY created_at DESC`;
  return r.rows as SessionRow[];
}

export async function createPlaylist(p: Omit<PlaylistRow, "id" | "active" | "created_at">): Promise<PlaylistRow> {
  await ensureDb();
  const r = await sql`INSERT INTO playlists (name, type, url, server, username, password, raw) VALUES (${p.name}, ${p.type}, ${p.url}, ${p.server}, ${p.username}, ${p.password}, ${p.raw}) RETURNING *`;
  return r.rows[0] as PlaylistRow;
}
export async function listPlaylists(): Promise<PlaylistRow[]> {
  await ensureDb();
  const r = await sql`SELECT * FROM playlists ORDER BY created_at DESC`;
  return r.rows as PlaylistRow[];
}
export async function getPlaylist(id: number): Promise<PlaylistRow | null> {
  if (!Number.isInteger(id)) return null;
  await ensureDb();
  const r = await sql`SELECT * FROM playlists WHERE id = ${id}`;
  return (r.rows[0] as PlaylistRow) ?? null;
}
export async function deletePlaylist(id: number): Promise<void> {
  await ensureDb();
  await sql`DELETE FROM playlists WHERE id = ${id}`;
}

export async function replacePlaylistChannels(playlistId: number, channels: { name: string; logo?: string; group?: string; url: string }[]): Promise<void> {
  await ensureDb();
  await inTx(async (q) => {
    await q("DELETE FROM playlist_channels WHERE playlist_id = $1", [playlistId]);
    for (let s = 0; s < channels.length; s += CHUNK) {
      const part = channels.slice(s, s + CHUNK);
      await q(
        `INSERT INTO playlist_channels (playlist_id, idx, name, logo, "group", url)
         SELECT $1::int, t.idx, t.name, t.logo, t."group", t.url
         FROM unnest($2::int[], $3::text[], $4::text[], $5::text[], $6::text[]) AS t(idx, name, logo, "group", url)`,
        [playlistId, part.map((_, i) => s + i), part.map((c) => c.name), part.map((c) => c.logo ?? null), part.map((c) => c.group ?? null), part.map((c) => c.url)]
      );
    }
  });
}
export async function listPlaylistChannels(playlistId: number): Promise<{ idx: number; name: string; logo: string | null; group: string | null; url: string }[]> {
  await ensureDb();
  const r = await sql`SELECT idx, name, logo, "group", url FROM playlist_channels WHERE playlist_id = ${playlistId} ORDER BY idx`;
  return r.rows as any[];
}
export async function replaceXtreamItems(playlistId: number, kind: "movie" | "series", items: { id: string; name: string; logo?: string; group?: string; ext?: string; year?: string }[]): Promise<void> {
  await ensureDb();
  await inTx(async (q) => {
    await q("DELETE FROM xtream_items WHERE playlist_id = $1 AND kind = $2", [playlistId, kind]);
    for (let s = 0; s < items.length; s += CHUNK) {
      const part = items.slice(s, s + CHUNK);
      await q(
        `INSERT INTO xtream_items (playlist_id, kind, item_id, name, logo, "group", ext, year)
         SELECT $1::int, $2::text, t.item_id, t.name, t.logo, t."group", t.ext, t.year
         FROM unnest($3::text[], $4::text[], $5::text[], $6::text[], $7::text[], $8::text[]) AS t(item_id, name, logo, "group", ext, year)
         ON CONFLICT (playlist_id, kind, item_id) DO NOTHING`,
        [playlistId, kind, part.map((i) => i.id), part.map((i) => i.name), part.map((i) => i.logo ?? null), part.map((i) => i.group ?? null), part.map((i) => i.ext ?? null), part.map((i) => i.year ?? null)]
      );
    }
  });
}
export async function listXtreamItems(playlistId: number, kind: string): Promise<{ item_id: string; name: string; logo: string | null; group: string | null; ext: string | null; year: string | null }[]> {
  await ensureDb();
  const r = await sql`SELECT item_id, name, logo, "group", ext, year FROM xtream_items WHERE playlist_id = ${playlistId} AND kind = ${kind} ORDER BY name`;
  return r.rows as any[];
}

export async function getClientChannelUrls(clientId: number): Promise<string[]> {
  await ensureDb();
  const r = await sql`SELECT channel_url FROM client_channels WHERE client_id = ${clientId}`;
  return r.rows.map((x) => x.channel_url as string);
}
export async function setClientChannels(clientId: number, urls: string[]): Promise<void> {
  await ensureDb();
  await inTx(async (q) => {
    await q("DELETE FROM client_channels WHERE client_id = $1", [clientId]);
    for (let s = 0; s < urls.length; s += CHUNK) {
      await q(
        "INSERT INTO client_channels (client_id, channel_url) SELECT $1::int, u FROM unnest($2::text[]) AS u ON CONFLICT DO NOTHING",
        [clientId, urls.slice(s, s + CHUNK)]
      );
    }
  });
}
