-- 支援合作藥師（PHARMACY_PARTNER）雲端帳號登入，並將藥師與家庭健康資料完全隔離（family_id 可為 NULL）
DROP TABLE IF EXISTS sessions;
DROP TABLE IF EXISTS users;

CREATE TABLE users (
  user_id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  display_name TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  password_salt TEXT NOT NULL,
  password_iterations INTEGER NOT NULL DEFAULT 100000,
  family_id TEXT REFERENCES families(family_id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK (role IN (
    'PRIMARY_CAREGIVER',
    'CO_CAREGIVER',
    'GRANDPARENT_CO_CAREGIVER',
    'SELF_CAREE',
    'PHARMACY_PARTNER'
  )),
  linked_pharmacy_id TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_users_family_id
  ON users (family_id);

CREATE TABLE sessions (
  token_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
  family_id TEXT REFERENCES families(family_id) ON DELETE CASCADE,
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_sessions_user_id
  ON sessions (user_id);

CREATE INDEX IF NOT EXISTS idx_sessions_expires_at
  ON sessions (expires_at);
