-- 好家在 CareCompanion — 家庭健康與身分驗證獨立 D1 資料庫 (care-companion-health-db)
-- 嚴格實體隔離於 care-companion-commerce-db，落實《個人資料保護法》第 6 條邊界。

CREATE TABLE IF NOT EXISTS families (
  family_id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  invite_code TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS users (
  user_id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  display_name TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  password_salt TEXT NOT NULL,
  password_iterations INTEGER NOT NULL DEFAULT 100000,
  family_id TEXT NOT NULL REFERENCES families(family_id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK (role IN (
    'PRIMARY_CAREGIVER',
    'CO_CAREGIVER',
    'GRANDPARENT_CO_CAREGIVER',
    'SELF_CAREE'
  )),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_users_family_id
  ON users (family_id);

CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
  family_id TEXT NOT NULL REFERENCES families(family_id) ON DELETE CASCADE,
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_sessions_user_id
  ON sessions (user_id);

CREATE INDEX IF NOT EXISTS idx_sessions_expires_at
  ON sessions (expires_at);

CREATE TABLE IF NOT EXISTS family_states (
  family_id TEXT PRIMARY KEY REFERENCES families(family_id) ON DELETE CASCADE,
  state_json TEXT NOT NULL,
  version INTEGER NOT NULL DEFAULT 1,
  updated_by_user_id TEXT NOT NULL,
  updated_by_name TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS auth_audit_logs (
  log_id TEXT PRIMARY KEY,
  family_id TEXT,
  user_id TEXT,
  action TEXT NOT NULL CHECK (action IN (
    'REGISTER',
    'JOIN_FAMILY',
    'LOGIN_SUCCESS',
    'LOGIN_FAILED',
    'LOGOUT',
    'STATE_SAVED',
    'STATE_CONFLICT'
  )),
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_auth_audit_logs_family
  ON auth_audit_logs (family_id, created_at DESC);
