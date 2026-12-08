/**
 * SQLite schema for the AI Creative Studio.
 *
 * Applied idempotently on first database access (see lib/db.ts).
 * Every user-owned row carries user_id (directly or via its conversation) so
 * all queries can be scoped to the signed-in user.
 */
export const SCHEMA_SQL = /* sql */ `
CREATE TABLE IF NOT EXISTS users (
  id             TEXT PRIMARY KEY,
  email          TEXT NOT NULL UNIQUE COLLATE NOCASE,
  name           TEXT NOT NULL,
  password_hash  TEXT NOT NULL,
  created_at     INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS sessions (
  token_hash     TEXT PRIMARY KEY,           -- sha256 of the cookie token; raw token never stored
  user_id        TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at     INTEGER NOT NULL,
  expires_at     INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);

CREATE TABLE IF NOT EXISTS conversations (
  id                    TEXT PRIMARY KEY,
  user_id               TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title                 TEXT NOT NULL DEFAULT 'New chat',
  fal_conversation_id   TEXT,                -- fal Agent conversation id (response.fal.conversation_id)
  created_at            INTEGER NOT NULL,
  updated_at            INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_conversations_user ON conversations(user_id, updated_at DESC);

CREATE TABLE IF NOT EXISTS messages (
  id               TEXT PRIMARY KEY,
  conversation_id  TEXT NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
  role             TEXT NOT NULL CHECK (role IN ('user','assistant')),
  content          TEXT NOT NULL DEFAULT '',  -- user prompt text, or the assistant's final output_text
  attachments      TEXT NOT NULL DEFAULT '[]',-- JSON: [{kind,url,mimeType,artifactId?,name?}] (user messages)
  fal_response_id  TEXT,                      -- fal Agent response id (assistant messages)
  status           TEXT,                      -- queued|in_progress|completed|incomplete|failed|cancelled
  phase            TEXT,                      -- queued|running|waiting_for_input|cancelling|finished
  snapshot         TEXT,                      -- JSON: latest full AgentResponse snapshot
  cost_usd         REAL NOT NULL DEFAULT 0,   -- usage.cost (settled, else estimated)
  created_at       INTEGER NOT NULL,
  updated_at       INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_messages_conversation ON messages(conversation_id, created_at);
CREATE UNIQUE INDEX IF NOT EXISTS idx_messages_response ON messages(fal_response_id) WHERE fal_response_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS assets (
  id               TEXT PRIMARY KEY,
  user_id          TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  conversation_id  TEXT REFERENCES conversations(id) ON DELETE SET NULL,
  message_id       TEXT REFERENCES messages(id) ON DELETE SET NULL,
  source           TEXT NOT NULL CHECK (source IN ('generated','upload','url')),
  fal_artifact_id  TEXT,                      -- fal artifact id for generated media
  media_type       TEXT,                      -- image|video|audio|3d|file
  mime_type        TEXT,
  remote_url       TEXT NOT NULL,             -- fal CDN / storage URL (or user-supplied URL)
  url_expires_at   TEXT,
  local_path       TEXT,                      -- stored copy: file name in MEDIA_DIR, or a Vercel Blob URL
  prompt           TEXT,
  metadata         TEXT NOT NULL DEFAULT '{}',
  created_at       INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_assets_user ON assets(user_id, created_at DESC);
CREATE UNIQUE INDEX IF NOT EXISTS idx_assets_artifact ON assets(user_id, fal_artifact_id) WHERE fal_artifact_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS skills (
  id                TEXT PRIMARY KEY,
  user_id           TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name              TEXT NOT NULL,
  description       TEXT NOT NULL DEFAULT '',
  icon              TEXT NOT NULL DEFAULT '✨',
  prompt_template   TEXT NOT NULL,            -- may contain {{input}} placeholder
  preferred_models  TEXT NOT NULL DEFAULT '{}',-- JSON: { "text-to-image": "fal-ai/flux/dev", ... }
  created_at        INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_skills_user ON skills(user_id, created_at);
`;
