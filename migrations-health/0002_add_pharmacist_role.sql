-- 支援合作藥師（PHARMACY_PARTNER）雲端帳號登入，並將藥師與家庭健康資料完全隔離（family_id 可為 NULL）
-- 使用 SQLite 安全重建表模式，保留既有 users 與 sessions 資料避免資料遺失
PRAGMA foreign_keys = OFF;

CREATE TABLE users_new (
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

INSERT INTO users_new (
  user_id, email, display_name, password_hash, password_salt,
  password_iterations, family_id, role, linked_pharmacy_id, created_at, updated_at
)
SELECT
  user_id, email, display_name, password_hash, password_salt,
  password_iterations, family_id, role, NULL, created_at, updated_at
FROM users;

DROP TABLE users;
ALTER TABLE users_new RENAME TO users;

CREATE INDEX IF NOT EXISTS idx_users_family_id
  ON users (family_id);

CREATE TABLE sessions_new (
  token_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
  family_id TEXT REFERENCES families(family_id) ON DELETE CASCADE,
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL
);

INSERT INTO sessions_new (token_hash, user_id, family_id, expires_at, created_at)
SELECT token_hash, user_id, family_id, expires_at, created_at
FROM sessions;

DROP TABLE sessions;
ALTER TABLE sessions_new RENAME TO sessions;

CREATE INDEX IF NOT EXISTS idx_sessions_user_id
  ON sessions (user_id);

CREATE INDEX IF NOT EXISTS idx_sessions_expires_at
  ON sessions (expires_at);

PRAGMA foreign_keys = ON;
