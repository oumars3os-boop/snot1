-- Idempotent Turso/libSQL migration matching the channel-pack tables in src/lib/db.ts.
-- The users table must already exist.
CREATE TABLE IF NOT EXISTS channel_groups (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  created_by INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
);

CREATE TABLE IF NOT EXISTS channel_group_channels (
  group_id INTEGER NOT NULL REFERENCES channel_groups(id) ON DELETE CASCADE,
  channel_url TEXT NOT NULL,
  PRIMARY KEY (group_id, channel_url)
);
