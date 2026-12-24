-- Hold & Hop - D1 schema
-- npx wrangler d1 execute holdnhop --remote --file=worker/schema.sql

CREATE TABLE IF NOT EXISTS players (
  id          TEXT PRIMARY KEY,
  name        TEXT NOT NULL,
  token_hash  TEXT NOT NULL,
  push_token  TEXT,
  created_at  INTEGER NOT NULL
);

-- one row per player per daily course, keeps the best run
CREATE TABLE IF NOT EXISTS daily_scores (
  day         TEXT NOT NULL,
  player_id   TEXT NOT NULL,
  best        INTEGER NOT NULL,
  perfects    INTEGER NOT NULL DEFAULT 0,
  runs        INTEGER NOT NULL DEFAULT 0,
  steady      INTEGER NOT NULL DEFAULT 0,
  updated_at  INTEGER NOT NULL,
  PRIMARY KEY (day, player_id)
);
CREATE INDEX IF NOT EXISTS idx_scores_day_best ON daily_scores (day, best DESC);

CREATE TABLE IF NOT EXISTS groups (
  code        TEXT PRIMARY KEY,
  name        TEXT NOT NULL,
  owner_id    TEXT NOT NULL,
  created_at  INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS group_members (
  code        TEXT NOT NULL,
  player_id   TEXT NOT NULL,
  joined_at   INTEGER NOT NULL,
  PRIMARY KEY (code, player_id)
);
CREATE INDEX IF NOT EXISTS idx_members_player ON group_members (player_id);

-- stops us sending the same "you got beaten" push more than once a day
CREATE TABLE IF NOT EXISTS notify_log (
  player_id   TEXT NOT NULL,
  day         TEXT NOT NULL,
  kind        TEXT NOT NULL,
  PRIMARY KEY (player_id, day, kind)
);
