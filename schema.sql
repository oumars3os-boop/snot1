-- Schema PostgreSQL de référence. L'application crée et met à jour ce schéma au démarrage.

CREATE TABLE IF NOT EXISTS users (
  id SERIAL PRIMARY KEY,
  mac TEXT UNIQUE,
  phone TEXT UNIQUE,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'client',
  expires_at TEXT,
  name TEXT,
  email TEXT,
  vod_enabled INTEGER NOT NULL DEFAULT 1,
  favorites_customized INTEGER NOT NULL DEFAULT 0,
  vlc_token TEXT,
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

CREATE TABLE IF NOT EXISTS app_tokens (
  token_hash TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  device_id TEXT NOT NULL,
  device_name TEXT NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  revoked_at TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS playlists (
  id SERIAL PRIMARY KEY,
  name TEXT NOT NULL,
  type TEXT NOT NULL,
  url TEXT,
  server TEXT,
  username TEXT,
  password TEXT,
  raw TEXT,
  active INTEGER NOT NULL DEFAULT 1,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS playlist_channels (
  playlist_id INTEGER NOT NULL REFERENCES playlists(id) ON DELETE CASCADE,
  idx INTEGER NOT NULL,
  name TEXT NOT NULL,
  logo TEXT,
  "group" TEXT,
  url TEXT NOT NULL,
  PRIMARY KEY (playlist_id, idx)
);

CREATE TABLE IF NOT EXISTS xtream_items (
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
);

CREATE TABLE IF NOT EXISTS client_channels (
  client_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  channel_url TEXT NOT NULL,
  PRIMARY KEY (client_id, channel_url)
);

CREATE TABLE IF NOT EXISTS client_favorites (
  client_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  channel_url TEXT NOT NULL,
  PRIMARY KEY (client_id, channel_url)
);

CREATE TABLE IF NOT EXISTS channel_groups (
  id SERIAL PRIMARY KEY,
  name TEXT NOT NULL,
  created_by INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS channel_group_channels (
  group_id INTEGER NOT NULL REFERENCES channel_groups(id) ON DELETE CASCADE,
  channel_url TEXT NOT NULL,
  PRIMARY KEY (group_id, channel_url)
);

CREATE TABLE IF NOT EXISTS client_preferences (
  client_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  last_watched_url TEXT,
  startup_channel_url TEXT,
  auto_play INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS subscriptions (
  id SERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  statut TEXT NOT NULL DEFAULT 'actif',
  nb_chaines_max INTEGER NOT NULL DEFAULT 20000
);

CREATE INDEX IF NOT EXISTS idx_xtream_list ON xtream_items (playlist_id, kind, name);
CREATE INDEX IF NOT EXISTS idx_xtream_group ON xtream_items (playlist_id, kind, "group");
CREATE INDEX IF NOT EXISTS idx_channels_group ON playlist_channels (playlist_id, "group");
CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions (user_id);
CREATE UNIQUE INDEX IF NOT EXISTS idx_app_tokens_one_active_per_user
  ON app_tokens (user_id) WHERE revoked_at IS NULL;
