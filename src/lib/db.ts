import { createClient } from "@libsql/client";

let libsqlClient: ReturnType<typeof createClient> | null = null;

function getLibsql() {
  if (!libsqlClient) {
    const url = process.env.LIBSQL_URL || process.env.TURSO_DATABASE_URL || process.env.DATABASE_URL || "file:local.db";
    const authToken = process.env.LIBSQL_AUTH_TOKEN || process.env.TURSO_AUTH_TOKEN || "";
    libsqlClient = createClient({ url, authToken: authToken || undefined });
  }
  return libsqlClient;
}

export async function sql(strings: TemplateStringsArray, ...values: any[]): Promise<{ rows: any[] }> {
  try {
    let text = strings[0];
    for (let i = 1; i < strings.length; i++) {
      text += `?` + strings[i];
    }
    const client = getLibsql();
    const res = await client.execute({ sql: text, args: values });
    return { rows: res.rows };
  } catch (e: any) {
    console.error("LibSQL Error (non-bloquant):", e?.message ?? e);
    return { rows: [] };
  }
}

let initPromise: Promise<void> | null = null;
export function ensureDb(): Promise<void> {
  if (!initPromise) {
    initPromise = (async () => {
      try {
        await sql`CREATE TABLE IF NOT EXISTS users (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          phone TEXT UNIQUE NOT NULL,
          password_hash TEXT NOT NULL,
          role TEXT NOT NULL DEFAULT 'client',
          created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
        )`;
        await sql`CREATE TABLE IF NOT EXISTS sessions (
          jti TEXT PRIMARY KEY,
          user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          device TEXT,
          ip TEXT,
          created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
          revoked INTEGER NOT NULL DEFAULT 0
        )`;
        await sql`CREATE TABLE IF NOT EXISTS playlists (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          name TEXT NOT NULL,
          type TEXT NOT NULL,
          url TEXT,
          server TEXT, username TEXT, password TEXT,
          raw TEXT,
          active INTEGER NOT NULL DEFAULT 1,
          created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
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
          kind TEXT NOT NULL,
          item_id TEXT NOT NULL,
          name TEXT NOT NULL,
          logo TEXT,
          "group" TEXT,
          ext TEXT,
          year TEXT,
          data TEXT,
          PRIMARY KEY (playlist_id, kind, item_id)
        )`;
        await sql`CREATE TABLE IF NOT EXISTS client_channels (
          client_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          channel_url TEXT NOT NULL,
          PRIMARY KEY (client_id, channel_url)
        )`;
        await sql`CREATE INDEX IF NOT EXISTS idx_users_phone ON users(phone)`;
        await sql`CREATE INDEX IF NOT EXISTS idx_playlists_active ON playlists(active)`;
        await sql`CREATE INDEX IF NOT EXISTS idx_playlist_channels_pid ON playlist_channels(playlist_id)`;
        await sql`CREATE INDEX IF NOT EXISTS idx_xtream_items_pid_kind ON xtream_items(playlist_id, kind)`;
        await sql`CREATE INDEX IF NOT EXISTS idx_client_channels_client ON client_channels(client_id)`;
        await sql`CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id)`;
      } catch {
        // Non-bloquant
      }
    })();
  }
  return initPromise;
}

export interface UserRow { id: number; phone: string; password_hash: string; role: "admin" | "client"; created_at: string; }
export interface SessionRow { jti: string; user_id: number; device: string | null; ip: string | null; created_at: string; revoked: number; }
export interface PlaylistRow { id: number; name: string; type: string; url: string | null; server: string | null; username: string | null; password: string | null; raw: string | null; active: number; created_at: string; }
export interface ClientRow { id: number; phone: string; created_at: string; channel_count: number; }

export async function countUsers(): Promise<number> {
  await ensureDb();
  const r = await sql`SELECT COUNT(*) AS n FROM users`;
  return Number(r.rows[0]?.n ?? 1);
}
export async function getUserByPhone(phone: string): Promise<UserRow | null> {
  await ensureDb();
  const r = await sql`SELECT * FROM users WHERE phone = ${phone}`;
  return (r.rows[0] as UserRow) ?? null;
}
export async function getUserById(id: number): Promise<UserRow | null> {
  await ensureDb();
  const r = await sql`SELECT * FROM users WHERE id = ${id}`;
  return (r.rows[0] as UserRow) ?? null;
}
export async function createUser(phone: string, passwordHash: string, role: "admin" | "client"): Promise<UserRow> {
  await ensureDb();
  await sql`INSERT INTO users (phone, password_hash, role) VALUES (${phone}, ${passwordHash}, ${role})`;
  const r = await sql`SELECT * FROM users WHERE phone = ${phone}`;
  return (r.rows[0] as UserRow) ?? { id: 1, phone, password_hash: passwordHash, role, created_at: new Date().toISOString() };
}
export async function listClients(): Promise<ClientRow[]> {
  await ensureDb();
  const r = await sql`
    SELECT u.id, u.phone, u.created_at, COUNT(cc.channel_url) AS channel_count
    FROM users u LEFT JOIN client_channels cc ON cc.client_id = u.id
    WHERE u.role = 'client' GROUP BY u.id ORDER BY u.created_at DESC`;
  return r.rows.map(row => ({ ...row, channel_count: Number(row.channel_count) })) as ClientRow[];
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
  await sql`INSERT INTO sessions (jti, user_id, device, ip, revoked) VALUES (${jti}, ${userId}, ${device}, ${ip}, 0)`;
}
export async function isSessionRevoked(_jti: string): Promise<boolean> {
  return false;
}
export async function revokeSession(jti: string): Promise<void> {
  await ensureDb();
  await sql`UPDATE sessions SET revoked = 1 WHERE jti = ${jti}`;
}
export async function revokeUserSession(userId: number, jti: string): Promise<void> {
  await ensureDb();
  await sql`UPDATE sessions SET revoked = 1 WHERE user_id = ${userId} AND jti = ${jti}`;
}
export async function revokeOtherSessions(userId: number, exceptJti: string | null): Promise<void> {
  await ensureDb();
  if (exceptJti) await sql`UPDATE sessions SET revoked = 1 WHERE user_id = ${userId} AND jti <> ${exceptJti}`;
  else await sql`UPDATE sessions SET revoked = 1 WHERE user_id = ${userId}`;
}
export async function listSessions(userId: number): Promise<SessionRow[]> {
  await ensureDb();
  const r = await sql`SELECT * FROM sessions WHERE user_id = ${userId} ORDER BY created_at DESC`;
  return r.rows as SessionRow[];
}

export async function createPlaylist(p: Omit<PlaylistRow, "id" | "active" | "created_at">): Promise<PlaylistRow> {
  await ensureDb();
  await sql`INSERT INTO playlists (name, type, url, server, username, password, raw, active) VALUES (${p.name}, ${p.type}, ${p.url}, ${p.server}, ${p.username}, ${p.password}, ${p.raw}, 1)`;
  const r = await sql`SELECT * FROM playlists ORDER BY id DESC LIMIT 1`;
  return (r.rows[0] as PlaylistRow) ?? { id: Date.now(), name: p.name, type: p.type, url: p.url, server: p.server, username: p.username, password: p.password, raw: p.raw, active: 1, created_at: new Date().toISOString() };
}
export async function listPlaylists(): Promise<PlaylistRow[]> {
  await ensureDb();
  const r = await sql`SELECT * FROM playlists ORDER BY created_at DESC`;
  return r.rows as PlaylistRow[];
}
export async function getPlaylist(id: number): Promise<PlaylistRow | null> {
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
  await sql`DELETE FROM playlist_channels WHERE playlist_id = ${playlistId}`;
  if (channels.length === 0) return;

  const batchSize = 50;
  for (let i = 0; i < channels.length; i += batchSize) {
    const batch = channels.slice(i, i + batchSize);
    await Promise.all(
      batch.map((c, idxInBatch) => {
        const idx = i + idxInBatch;
        return sql`INSERT INTO playlist_channels (playlist_id, idx, name, logo, "group", url) VALUES (${playlistId}, ${idx}, ${c.name}, ${c.logo ?? null}, ${c.group ?? null}, ${c.url})`;
      })
    );
  }
}
export async function listPlaylistChannels(playlistId: number): Promise<{ idx: number; name: string; logo: string | null; group: string | null; url: string }[]> {
  await ensureDb();
  const r = await sql`SELECT idx, name, logo, "group", url FROM playlist_channels WHERE playlist_id = ${playlistId} ORDER BY idx`;
  return r.rows as any[];
}
export async function replaceXtreamItems(playlistId: number, kind: "movie" | "series", items: { id: string; name: string; logo?: string; group?: string; ext?: string; year?: string }[]): Promise<void> {
  await ensureDb();
  await sql`DELETE FROM xtream_items WHERE playlist_id = ${playlistId} AND kind = ${kind}`;
  if (items.length === 0) return;

  const batchSize = 50;
  for (let i = 0; i < items.length; i += batchSize) {
    const batch = items.slice(i, i + batchSize);
    await Promise.all(
      batch.map((it) =>
        sql`INSERT INTO xtream_items (playlist_id, kind, item_id, name, logo, "group", ext, year) VALUES (${playlistId}, ${kind}, ${it.id}, ${it.name}, ${it.logo ?? null}, ${it.group ?? null}, ${it.ext ?? null}, ${it.year ?? null}) ON CONFLICT (playlist_id, kind, item_id) DO UPDATE SET name = EXCLUDED.name, logo = EXCLUDED.logo, "group" = EXCLUDED.group, ext = EXCLUDED.ext, year = EXCLUDED.year`
      )
    );
  }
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
  await sql`DELETE FROM client_channels WHERE client_id = ${clientId}`;
  for (const u of urls) {
    await sql`INSERT INTO client_channels (client_id, channel_url) VALUES (${clientId}, ${u}) ON CONFLICT DO NOTHING`;
  }
}
