-- Schéma SNOT (PostgreSQL / Supabase). Facultatif : l'application crée ces tables toute seule au premier lancement.
-- Si vous aviez créé les tables avec l'ancien schema.sql, l'appli convertit automatiquement les colonnes BOOLEAN en INTEGER.

CREATE TABLE IF NOT EXISTS users (
  id SERIAL PRIMARY KEY,
  phone TEXT UNIQUE NOT NULL,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'client',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS sessions (
  jti TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  device TEXT,
  ip TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  revoked INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS playlists (
  id SERIAL PRIMARY KEY,
  name TEXT NOT NULL,
  type TEXT NOT NULL,           -- 'api' | 'url' | 'text'
  url TEXT, server TEXT, username TEXT, password TEXT, raw TEXT,
  active INTEGER NOT NULL DEFAULT 1,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS playlist_channels (
  playlist_id INTEGER NOT NULL REFERENCES playlists(id) ON DELETE CASCADE,
  idx INTEGER NOT NULL,
  name TEXT NOT NULL, logo TEXT, "group" TEXT, url TEXT NOT NULL,
  PRIMARY KEY (playlist_id, idx)
);

CREATE TABLE IF NOT EXISTS xtream_items (
  playlist_id INTEGER NOT NULL REFERENCES playlists(id) ON DELETE CASCADE,
  kind TEXT NOT NULL,           -- 'movie' | 'series'
  item_id TEXT NOT NULL,
  name TEXT NOT NULL, logo TEXT, "group" TEXT, ext TEXT, year TEXT, data TEXT,
  PRIMARY KEY (playlist_id, kind, item_id)
);

CREATE TABLE IF NOT EXISTS client_channels (
  client_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  channel_url TEXT NOT NULL,
  PRIMARY KEY (client_id, channel_url)
);

CREATE INDEX IF NOT EXISTS idx_xtream_list ON xtream_items (playlist_id, kind, name);
CREATE INDEX IF NOT EXISTS idx_xtream_group ON xtream_items (playlist_id, kind, "group");
CREATE INDEX IF NOT EXISTS idx_channels_group ON playlist_channels (playlist_id, "group");
CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions (user_id);
