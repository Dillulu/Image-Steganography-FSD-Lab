import { DatabaseSync } from "node:sqlite";
import bcrypt from "bcryptjs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const DB_PATH = path.join(__dirname, "stego_studio.db");

export const db = new DatabaseSync(DB_PATH);

db.exec(`
  PRAGMA foreign_keys = ON;
  PRAGMA journal_mode = WAL;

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

  CREATE TABLE IF NOT EXISTS system_settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL,
    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );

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
`);

function seedDefaults() {
  const insertSetting = db.prepare(
    "INSERT OR IGNORE INTO system_settings (key, value) VALUES (?, ?)"
  );
  insertSetting.run("max_upload_mb", "10");
  insertSetting.run("maintenance_mode", "false");
  insertSetting.run(
    "site_notice",
    "CS-301L Full Stack Development CCA — Zero-Ghosting Steganography Studio"
  );

  const userCountRow = db.prepare("SELECT COUNT(*) AS count FROM users").get();
  let adminId;
  let userId;

  if (userCountRow.count === 0) {
    const insertUser = db.prepare(`
      INSERT INTO users (name, email, password_hash, role, status)
      VALUES (?, ?, ?, ?, ?)
    `);

    const adminHash = bcrypt.hashSync("Admin@123", 10);
    const userHash = bcrypt.hashSync("User@123", 10);

    const adminRes = insertUser.run(
      "Hamza Tahir",
      "admin@stego.local",
      adminHash,
      "admin",
      "active"
    );
    const userRes = insertUser.run(
      "Haseeb Khan",
      "haseeb@stego.local",
      userHash,
      "user",
      "active"
    );

    adminId = Number(adminRes.lastInsertRowid);
    userId = Number(userRes.lastInsertRowid);
  } else {
    const adminRow = db
      .prepare("SELECT id FROM users WHERE role = 'admin' ORDER BY id ASC LIMIT 1")
      .get();
    const userRow = db
      .prepare("SELECT id FROM users WHERE role = 'user' ORDER BY id ASC LIMIT 1")
      .get();
    adminId = adminRow?.id ?? 1;
    userId = userRow?.id ?? adminId;
  }

  const recordCountRow = db.prepare("SELECT COUNT(*) AS count FROM stego_records").get();
  if (recordCountRow.count === 0) {
    const insertRecord = db.prepare(`
      INSERT INTO stego_records (
        user_id, operation, cover_filename, secret_filename, output_filename,
        lsb_bits, psnr_db, payload_bytes, decode_mode, status
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    const r1 = insertRecord.run(
      userId,
      "encode",
      "campus_aerial.png",
      "lab_blueprint.png",
      "stego.png",
      1,
      54.18,
      48210,
      null,
      "success"
    );
    const r2 = insertRecord.run(
      adminId,
      "encode",
      "mountain_sunset.jpg",
      "cipher_qr.png",
      "stego.png",
      1,
      52.64,
      31480,
      null,
      "success"
    );
    const r3 = insertRecord.run(
      userId,
      "decode",
      "stego_verified.png",
      null,
      "recovered.png",
      null,
      null,
      48210,
      "STG2-1bit",
      "success"
    );

    const logCountRow = db.prepare("SELECT COUNT(*) AS count FROM audit_logs").get();
    if (logCountRow.count === 0) {
      const insertLog = db.prepare(`
        INSERT INTO audit_logs (actor_user_id, action, target, details)
        VALUES (?, ?, ?, ?)
      `);
      insertLog.run(
        adminId,
        "SYSTEM_INIT",
        "system_settings",
        "Initialized Zero-Ghosting Steganography Studio database and default settings"
      );
      insertLog.run(
        userId,
        "STEGO_ENCODE",
        `record:${Number(r1.lastInsertRowid)}`,
        "Encoded lab_blueprint.png into campus_aerial.png (1-bit, 54.18 dB)"
      );
      insertLog.run(
        userId,
        "STEGO_DECODE",
        `record:${Number(r3.lastInsertRowid)}`,
        "Decoded stego_verified.png (STG2-1bit)"
      );
    }
  }
}

seedDefaults();

export function getSettingsMap() {
  const rows = db.prepare("SELECT key, value FROM system_settings").all();
  const settings = {};
  for (const row of rows) {
    settings[row.key] = row.value;
  }
  return settings;
}

export function sanitizeUser(user) {
  if (!user) return null;
  const { password_hash: _ignored, ...safeUser } = user;
  return safeUser;
}

export default db;
