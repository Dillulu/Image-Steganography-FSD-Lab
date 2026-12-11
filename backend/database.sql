-- =============================================================================
-- CS-301L Full Stack Development CCA — Zero-Ghosting Steganography Studio
-- SQLite Database Schema & Seed Reference (Node.js 24 node:sqlite)
-- =============================================================================

PRAGMA foreign_keys = ON;

-- 1. Users & Role-Based Access Control (RBAC)
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  email TEXT UNIQUE NOT NULL,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'user' CHECK (role IN ('user', 'admin')),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'suspended')),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  last_login_at TEXT
);

-- 2. Steganography Operation History (Encode & Decode Records)
CREATE TABLE IF NOT EXISTS stego_records (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  operation TEXT NOT NULL CHECK (operation IN ('encode', 'decode')),
  cover_filename TEXT,
  secret_filename TEXT,
  output_filename TEXT,
  lsb_bits INTEGER,
  psnr_db REAL,
  payload_bytes INTEGER,
  decode_mode TEXT,
  status TEXT NOT NULL DEFAULT 'success',
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_stego_records_user_created
  ON stego_records(user_id, created_at DESC);

-- 3. System-Wide Runtime Settings (Admin Controlled)
CREATE TABLE IF NOT EXISTS system_settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- 4. Administrative & Security Audit Logs
CREATE TABLE IF NOT EXISTS audit_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  actor_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  action TEXT NOT NULL,
  target TEXT,
  details TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_audit_logs_created
  ON audit_logs(created_at DESC);

-- =============================================================================
-- Default System Settings Seed
-- =============================================================================
INSERT OR IGNORE INTO system_settings (key, value) VALUES
  ('max_upload_mb', '10'),
  ('maintenance_mode', 'false'),
  ('site_notice', 'CS-301L Full Stack Development CCA — Zero-Ghosting Steganography Studio');

-- =============================================================================
-- Initial Seed Reference (automatically inserted by db.js on first boot)
--   Admin: Hamza Tahir  <admin@stego.local>  (role='admin', status='active')
--   User:  Haseeb Khan  <haseeb@stego.local> (role='user',  status='active')
--   Initial 3 stego_records (2 encode, 1 decode) & 3 audit_logs
-- =============================================================================
