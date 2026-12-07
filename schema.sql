-- Schéma de base de données SNOT pour Supabase PostgreSQL
-- Exécutez ce script dans l'éditeur SQL de votre tableau de bord Supabase (SQL Editor)

CREATE TABLE IF NOT EXISTS public.users (
  id SERIAL PRIMARY KEY,
  auth_user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE,
  phone TEXT UNIQUE NOT NULL,
  password_hash TEXT,
  role TEXT NOT NULL DEFAULT 'client',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.sessions (
  jti TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  device TEXT,
  ip TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  revoked BOOLEAN NOT NULL DEFAULT false
);

CREATE TABLE IF NOT EXISTS public.playlists (
  id SERIAL PRIMARY KEY,
  name TEXT NOT NULL,
  type TEXT NOT NULL, -- 'api' | 'url' | 'text'
  url TEXT,
  server TEXT,
  username TEXT,
  password TEXT,
  raw TEXT,
  active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.playlists_channels (
  playlist_id INTEGER NOT NULL REFERENCES public.playlists(id) ON DELETE CASCADE,
  idx INTEGER NOT NULL,
  name TEXT NOT NULL,
  logo TEXT,
  "group" TEXT,
  url TEXT NOT NULL,
  PRIMARY KEY (playlist_id, idx)
);

CREATE TABLE IF NOT EXISTS public.playlist_channels (
  playlist_id INTEGER NOT NULL REFERENCES public.playlists(id) ON DELETE CASCADE,
  idx INTEGER NOT NULL,
  name TEXT NOT NULL,
  logo TEXT,
  "group" TEXT,
  url TEXT NOT NULL,
  PRIMARY KEY (playlist_id, idx)
);

CREATE TABLE IF NOT EXISTS public.xtream_items (
  playlist_id INTEGER NOT NULL REFERENCES public.playlists(id) ON DELETE CASCADE,
  kind TEXT NOT NULL, -- 'movie' | 'series'
  item_id TEXT NOT NULL,
  name TEXT NOT NULL,
  logo TEXT,
  "group" TEXT,
  ext TEXT,
  year TEXT,
  data JSONB,
  PRIMARY KEY (playlist_id, kind, item_id)
);

CREATE TABLE IF NOT EXISTS public.client_channels (
  client_id INTEGER NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  channel_url TEXT NOT NULL,
  PRIMARY KEY (client_id, channel_url)
);
