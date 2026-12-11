import express from "express";
import cors from "cors";
import multer from "multer";
import bcrypt from "bcryptjs";
import sharp from "sharp";
import { encodeImage, decodeImage } from "./steganography.js";
import { db, getSettingsMap, sanitizeUser } from "./db.js";
import { signToken, requireAuth, requireAdmin, logAudit } from "./auth.js";

const app = express();
const PORT = process.env.PORT || 8000;
const HARD_MAX_BYTES = 25 * 1024 * 1024; // 25 MB upper ceiling for Multer
const ALLOWED_TYPES = new Set(["image/png", "image/jpeg", "image/jpg"]);
const FALLBACK_PICSUM_IDS = [
  { id: 10, author: "Paul Jarvis" },
  { id: 15, author: "Paul Jarvis" },
  { id: 28, author: "Jerry Adney" },
  { id: 29, author: "Go Wild" },
  { id: 43, author: "Oleg Chursin" },
  { id: 54, author: "Nicholas Swanson" },
];

app.use(express.json());
app.use(
  cors({
    origin: ["http://localhost:3000", "http://127.0.0.1:3000"],
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization"],
    exposedHeaders: [
      "X-Stego-Bits",
      "X-Stego-PSNR",
      "X-Decode-Mode",
      "X-Record-Id",
    ],
  })
);

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: HARD_MAX_BYTES },
});

function checkMaintenance(req, res, next) {
  const settings = getSettingsMap();
  if (settings.maintenance_mode === "true" && req.user?.role !== "admin") {
    return res.status(503).json({
      detail:
        "System is currently in maintenance mode. Only administrators can perform steganography operations.",
    });
  }
  req.appSettings = settings;
  return next();
}

function getMaxUploadBytes(settings) {
  const mb = Number(settings?.max_upload_mb);
  const clampedMb = Number.isFinite(mb) && mb >= 1 && mb <= 25 ? mb : 10;
  return { mb: clampedMb, bytes: clampedMb * 1024 * 1024 };
}

function validateFile(file, label, maxBytes, maxMb) {
  if (!file) {
    return `${label} upload karna zaroori hai.`;
  }
  if (!ALLOWED_TYPES.has(file.mimetype)) {
    return "Sirf PNG ya JPG images upload ki ja sakti hain.";
  }
  if (file.size > maxBytes) {
    return `Image ka size ${maxMb} MB se zyada nahi hona chahiye.`;
  }
  return null;
}

function parsePositiveInt(raw) {
  const n = Number(raw);
  return Number.isInteger(n) && n > 0 ? n : null;
}

async function generateFallbackCoverPng(seedId) {
  const width = 960;
  const height = 640;
  const hueA = (seedId * 53) % 360;
  const hueB = (hueA + 48) % 360;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">
    <defs>
      <linearGradient id="g" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stop-color="hsl(${hueA}, 68%, 34%)"/>
        <stop offset="100%" stop-color="hsl(${hueB}, 72%, 18%)"/>
      </linearGradient>
    </defs>
    <rect width="100%" height="100%" fill="url(#g)"/>
    <circle cx="720" cy="180" r="140" fill="rgba(255,255,255,0.08)"/>
    <circle cx="240" cy="480" r="190" fill="rgba(255,255,255,0.06)"/>
  </svg>`;
  return sharp(Buffer.from(svg)).png().toBuffer();
}

// =============================================================================
// Health
// =============================================================================
app.get("/health", (_req, res) => {
  res.json({
    status: "ok",
    backend: "Node.js + Express",
    database: "SQLite (node:sqlite)",
    engine: "Zero-Ghosting Adaptive LSB (STG2)",
  });
});

// =============================================================================
// Authentication & Session
// =============================================================================
app.post("/api/auth/register", (req, res) => {
  const name = typeof req.body?.name === "string" ? req.body.name.trim() : "";
  const email =
    typeof req.body?.email === "string"
      ? req.body.email.trim().toLowerCase()
      : "";
  const password =
    typeof req.body?.password === "string" ? req.body.password : "";

  if (!name) {
    return res.status(400).json({ detail: "Name is required." });
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return res.status(400).json({ detail: "A valid email address is required." });
  }
  if (password.length < 6) {
    return res
      .status(400)
      .json({ detail: "Password must be at least 6 characters long." });
  }

  const existing = db
    .prepare("SELECT id FROM users WHERE email = ?")
    .get(email);
  if (existing) {
    return res
      .status(409)
      .json({ detail: "An account with this email already exists." });
  }

  const passwordHash = bcrypt.hashSync(password, 10);
  const info = db
    .prepare(
      `INSERT INTO users (name, email, password_hash, role, status, last_login_at)
       VALUES (?, ?, ?, 'user', 'active', CURRENT_TIMESTAMP)`
    )
    .run(name, email, passwordHash);

  const userId = Number(info.lastInsertRowid);
  const user = db
    .prepare(
      `SELECT id, name, email, role, status, created_at, last_login_at
       FROM users WHERE id = ?`
    )
    .get(userId);

  logAudit(userId, "AUTH_REGISTER", `user:${userId}`, `Registered ${email}`);

  return res.status(201).json({
    token: signToken(user),
    user,
  });
});

app.post("/api/auth/login", (req, res) => {
  const email =
    typeof req.body?.email === "string"
      ? req.body.email.trim().toLowerCase()
      : "";
  const password =
    typeof req.body?.password === "string" ? req.body.password : "";

  if (!email || !password) {
    return res
      .status(400)
      .json({ detail: "Email and password are required." });
  }

  const user = db.prepare("SELECT * FROM users WHERE email = ?").get(email);
  if (!user || !bcrypt.compareSync(password, user.password_hash)) {
    return res.status(401).json({ detail: "Invalid email or password." });
  }

  if (user.status === "suspended") {
    return res.status(403).json({
      detail: "Your account has been suspended. Contact an administrator.",
    });
  }

  db.prepare(
    "UPDATE users SET last_login_at = CURRENT_TIMESTAMP WHERE id = ?"
  ).run(user.id);

  const safeUser = sanitizeUser(
    db
      .prepare(
        `SELECT id, name, email, role, status, created_at, last_login_at
         FROM users WHERE id = ?`
      )
      .get(user.id)
  );

  logAudit(user.id, "AUTH_LOGIN", `user:${user.id}`, `Logged in (${user.role})`);

  return res.json({
    token: signToken(safeUser),
    user: safeUser,
  });
});

app.get("/api/auth/me", requireAuth, (req, res) => {
  return res.json({
    user: req.user,
    settings: getSettingsMap(),
  });
});

// =============================================================================
// Core Steganography (Protected + Persisted)
// =============================================================================
app.post(
  "/encode",
  requireAuth,
  checkMaintenance,
  upload.fields([
    { name: "cover", maxCount: 1 },
    { name: "secret", maxCount: 1 },
  ]),
  async (req, res) => {
    try {
      const { mb, bytes } = getMaxUploadBytes(req.appSettings);
      const coverFile = req.files?.cover?.[0];
      const secretFile = req.files?.secret?.[0];

      const coverErr = validateFile(coverFile, "Cover image", bytes, mb);
      if (coverErr) return res.status(400).json({ detail: coverErr });

      const secretErr = validateFile(secretFile, "Secret image", bytes, mb);
      if (secretErr) return res.status(400).json({ detail: secretErr });

      const { buffer, meta } = await encodeImage(
        coverFile.buffer,
        secretFile.buffer
      );

      const info = db
        .prepare(
          `INSERT INTO stego_records (
            user_id, operation, cover_filename, secret_filename, output_filename,
            lsb_bits, psnr_db, payload_bytes, status
          ) VALUES (?, 'encode', ?, ?, 'stego.png', ?, ?, ?, 'success')`
        )
        .run(
          req.user.id,
          coverFile.originalname || "cover.png",
          secretFile.originalname || "secret.png",
          meta.bitsPerChannel,
          meta.psnrDb,
          meta.payloadBytes
        );

      const recordId = Number(info.lastInsertRowid);
      logAudit(
        req.user.id,
        "STEGO_ENCODE",
        `record:${recordId}`,
        `Encoded ${secretFile.originalname || "secret"} into ${
          coverFile.originalname || "cover"
        } (${meta.bitsPerChannel}-bit, ${meta.psnrDb} dB)`
      );

      res.setHeader("Content-Type", "image/png");
      res.setHeader("Content-Disposition", "attachment; filename=stego.png");
      res.setHeader("X-Stego-Bits", String(meta.bitsPerChannel));
      res.setHeader("X-Stego-PSNR", String(meta.psnrDb));
      res.setHeader("X-Record-Id", String(recordId));
      return res.send(buffer);
    } catch (err) {
      return res.status(400).json({
        detail: err?.message || "Image hide karne mein masla aaya.",
      });
    }
  }
);

app.post(
  "/decode",
  requireAuth,
  checkMaintenance,
  upload.single("stego"),
  async (req, res) => {
    try {
      const { mb, bytes } = getMaxUploadBytes(req.appSettings);
      const stegoFile = req.file;

      const stegoErr = validateFile(stegoFile, "Stego image", bytes, mb);
      if (stegoErr) return res.status(400).json({ detail: stegoErr });

      const { buffer, meta } = await decodeImage(stegoFile.buffer);

      const info = db
        .prepare(
          `INSERT INTO stego_records (
            user_id, operation, cover_filename, output_filename,
            payload_bytes, decode_mode, status
          ) VALUES (?, 'decode', ?, 'recovered.png', ?, ?, 'success')`
        )
        .run(
          req.user.id,
          stegoFile.originalname || "stego.png",
          buffer.length,
          meta.mode
        );

      const recordId = Number(info.lastInsertRowid);
      logAudit(
        req.user.id,
        "STEGO_DECODE",
        `record:${recordId}`,
        `Decoded ${stegoFile.originalname || "stego.png"} (${meta.mode})`
      );

      res.setHeader("Content-Type", "image/png");
      res.setHeader("Content-Disposition", "attachment; filename=recovered.png");
      res.setHeader("X-Decode-Mode", meta.mode);
      res.setHeader("X-Record-Id", String(recordId));
      return res.send(buffer);
    } catch {
      return res.status(400).json({
        detail:
          "Is image mein koi hidden data nahi mila ya image corrupt ho chuki hai.",
      });
    }
  }
);

// =============================================================================
// User History Records
// =============================================================================
app.get("/api/records", requireAuth, (req, res) => {
  const search =
    typeof req.query.search === "string" ? req.query.search.trim() : "";
  const operation =
    typeof req.query.operation === "string" ? req.query.operation.trim() : "";

  const conditions = ["user_id = ?"];
  const params = [req.user.id];

  if (operation === "encode" || operation === "decode") {
    conditions.push("operation = ?");
    params.push(operation);
  }

  if (search) {
    const like = `%${search}%`;
    conditions.push(
      "(COALESCE(cover_filename, '') LIKE ? OR COALESCE(secret_filename, '') LIKE ? OR COALESCE(output_filename, '') LIKE ?)"
    );
    params.push(like, like, like);
  }

  const records = db
    .prepare(
      `SELECT * FROM stego_records
       WHERE ${conditions.join(" AND ")}
       ORDER BY id DESC`
    )
    .all(...params);

  return res.json({ records });
});

app.delete("/api/records/:id", requireAuth, (req, res) => {
  const recordId = parsePositiveInt(req.params.id);
  if (!recordId) {
    return res.status(400).json({ detail: "Invalid record ID." });
  }

  const record = db
    .prepare("SELECT * FROM stego_records WHERE id = ?")
    .get(recordId);
  if (!record) {
    return res.status(404).json({ detail: "Record not found." });
  }

  if (record.user_id !== req.user.id && req.user.role !== "admin") {
    return res
      .status(403)
      .json({ detail: "You do not have permission to delete this record." });
  }

  db.prepare("DELETE FROM stego_records WHERE id = ?").run(recordId);
  logAudit(
    req.user.id,
    "RECORD_DELETE",
    `record:${recordId}`,
    `Deleted ${record.operation} record #${recordId}`
  );

  return res.json({ deleted: true });
});

// =============================================================================
// External API Integration (Picsum Photos REST API + Proxy)
// =============================================================================
app.get("/api/external/sample-covers", requireAuth, async (_req, res) => {
  const mapItem = (id, author, width = 960, height = 640) => ({
    id: String(id),
    author,
    width,
    height,
    thumbnailUrl: `https://picsum.photos/id/${id}/320/213`,
    proxyUrl: `/api/external/sample-cover/${id}`,
  });

  try {
    const response = await fetch(
      "https://picsum.photos/v2/list?page=2&limit=6",
      { signal: AbortSignal.timeout(4000) }
    );
    if (!response.ok) {
      throw new Error(`Picsum HTTP ${response.status}`);
    }
    const list = await response.json();
    const items = Array.isArray(list)
      ? list
          .slice(0, 6)
          .map((item) =>
            mapItem(item.id, item.author || "Picsum Photographer", item.width, item.height)
          )
      : FALLBACK_PICSUM_IDS.map((f) => mapItem(f.id, f.author));

    return res.json({
      source: "Picsum Photos REST API",
      items,
    });
  } catch {
    return res.json({
      source: "Picsum Photos REST API",
      items: FALLBACK_PICSUM_IDS.map((f) => mapItem(f.id, f.author)),
    });
  }
});

app.get("/api/external/sample-cover/:id", requireAuth, async (req, res) => {
  const id = parsePositiveInt(req.params.id);
  if (!id) {
    return res.status(400).json({ detail: "Invalid sample cover ID." });
  }

  try {
    const response = await fetch(`https://picsum.photos/id/${id}/960/640`, {
      signal: AbortSignal.timeout(5000),
    });
    if (!response.ok) {
      throw new Error(`Picsum HTTP ${response.status}`);
    }
    const arrayBuf = await response.arrayBuffer();
    const buf = Buffer.from(arrayBuf);
    res.setHeader("Content-Type", "image/jpeg");
    res.setHeader("Cache-Control", "public, max-age=3600");
    return res.send(buf);
  } catch {
    const fallbackBuf = await generateFallbackCoverPng(id);
    res.setHeader("Content-Type", "image/png");
    return res.send(fallbackBuf);
  }
});

// =============================================================================
// Admin Panel Endpoints (RBAC: requireAuth + requireAdmin)
// =============================================================================
app.get("/api/admin/overview", requireAuth, requireAdmin, (_req, res) => {
  const userStats = db
    .prepare(
      `SELECT
        COUNT(*) AS totalUsers,
        SUM(CASE WHEN status = 'active' THEN 1 ELSE 0 END) AS activeUsers,
        SUM(CASE WHEN status = 'suspended' THEN 1 ELSE 0 END) AS suspendedUsers
       FROM users`
    )
    .get();

  const recordStats = db
    .prepare(
      `SELECT
        COUNT(*) AS totalOperations,
        SUM(CASE WHEN operation = 'encode' THEN 1 ELSE 0 END) AS encodeCount,
        SUM(CASE WHEN operation = 'decode' THEN 1 ELSE 0 END) AS decodeCount,
        ROUND(AVG(CASE WHEN operation = 'encode' THEN psnr_db END), 2) AS avgPsnr
       FROM stego_records`
    )
    .get();

  const recentLogs = db
    .prepare(
      `SELECT a.*, u.name AS actor_name, u.email AS actor_email
       FROM audit_logs a
       LEFT JOIN users u ON u.id = a.actor_user_id
       ORDER BY a.id DESC
       LIMIT 10`
    )
    .all();

  return res.json({
    stats: {
      totalUsers: userStats.totalUsers || 0,
      activeUsers: userStats.activeUsers || 0,
      suspendedUsers: userStats.suspendedUsers || 0,
      totalOperations: recordStats.totalOperations || 0,
      encodeCount: recordStats.encodeCount || 0,
      decodeCount: recordStats.decodeCount || 0,
      avgPsnr: recordStats.avgPsnr ?? null,
    },
    settings: getSettingsMap(),
    recentLogs,
  });
});

app.get("/api/admin/users", requireAuth, requireAdmin, (req, res) => {
  const search =
    typeof req.query.search === "string" ? req.query.search.trim() : "";
  const role = typeof req.query.role === "string" ? req.query.role.trim() : "";
  const status =
    typeof req.query.status === "string" ? req.query.status.trim() : "";

  const conditions = [];
  const params = [];

  if (search) {
    const like = `%${search}%`;
    conditions.push("(u.name LIKE ? OR u.email LIKE ?)");
    params.push(like, like);
  }
  if (role === "user" || role === "admin") {
    conditions.push("u.role = ?");
    params.push(role);
  }
  if (status === "active" || status === "suspended") {
    conditions.push("u.status = ?");
    params.push(status);
  }

  const whereClause =
    conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";

  const users = db
    .prepare(
      `SELECT
        u.id, u.name, u.email, u.role, u.status, u.created_at, u.last_login_at,
        COUNT(r.id) AS operation_count
       FROM users u
       LEFT JOIN stego_records r ON r.user_id = u.id
       ${whereClause}
       GROUP BY u.id
       ORDER BY u.id DESC`
    )
    .all(...params);

  return res.json({ users });
});

app.patch("/api/admin/users/:id", requireAuth, requireAdmin, (req, res) => {
  const targetId = parsePositiveInt(req.params.id);
  if (!targetId) {
    return res.status(400).json({ detail: "Invalid user ID." });
  }

  const existing = db
    .prepare(
      "SELECT id, name, email, role, status, created_at, last_login_at FROM users WHERE id = ?"
    )
    .get(targetId);
  if (!existing) {
    return res.status(404).json({ detail: "User not found." });
  }

  const nextRole =
    req.body?.role !== undefined ? req.body.role : existing.role;
  const nextStatus =
    req.body?.status !== undefined ? req.body.status : existing.status;

  if (nextRole !== "user" && nextRole !== "admin") {
    return res.status(400).json({ detail: "Role must be 'user' or 'admin'." });
  }
  if (nextStatus !== "active" && nextStatus !== "suspended") {
    return res
      .status(400)
      .json({ detail: "Status must be 'active' or 'suspended'." });
  }

  if (targetId === req.user.id && nextRole !== "admin") {
    return res
      .status(400)
      .json({ detail: "You cannot demote your own admin account." });
  }
  if (targetId === req.user.id && nextStatus !== "active") {
    return res
      .status(400)
      .json({ detail: "You cannot suspend your own account." });
  }

  db.prepare("UPDATE users SET role = ?, status = ? WHERE id = ?").run(
    nextRole,
    nextStatus,
    targetId
  );

  const updated = db
    .prepare(
      "SELECT id, name, email, role, status, created_at, last_login_at FROM users WHERE id = ?"
    )
    .get(targetId);

  logAudit(
    req.user.id,
    "ADMIN_USER_UPDATE",
    `user:${targetId}`,
    `Updated ${existing.email}: role=${nextRole}, status=${nextStatus}`
  );

  return res.json({ user: updated });
});

app.delete("/api/admin/users/:id", requireAuth, requireAdmin, (req, res) => {
  const targetId = parsePositiveInt(req.params.id);
  if (!targetId) {
    return res.status(400).json({ detail: "Invalid user ID." });
  }

  if (targetId === req.user.id) {
    return res
      .status(400)
      .json({ detail: "You cannot delete your own admin account." });
  }

  const existing = db
    .prepare("SELECT id, email FROM users WHERE id = ?")
    .get(targetId);
  if (!existing) {
    return res.status(404).json({ detail: "User not found." });
  }

  db.prepare("DELETE FROM users WHERE id = ?").run(targetId);
  logAudit(
    req.user.id,
    "ADMIN_USER_DELETE",
    `user:${targetId}`,
    `Deleted user ${existing.email}`
  );

  return res.json({ deleted: true });
});

app.get("/api/admin/records", requireAuth, requireAdmin, (req, res) => {
  const search =
    typeof req.query.search === "string" ? req.query.search.trim() : "";
  const operation =
    typeof req.query.operation === "string" ? req.query.operation.trim() : "";

  const conditions = [];
  const params = [];

  if (operation === "encode" || operation === "decode") {
    conditions.push("r.operation = ?");
    params.push(operation);
  }

  if (search) {
    const like = `%${search}%`;
    conditions.push(
      `(COALESCE(r.cover_filename, '') LIKE ?
        OR COALESCE(r.secret_filename, '') LIKE ?
        OR COALESCE(r.output_filename, '') LIKE ?
        OR COALESCE(u.name, '') LIKE ?
        OR COALESCE(u.email, '') LIKE ?)`
    );
    params.push(like, like, like, like, like);
  }

  const whereClause =
    conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";

  const records = db
    .prepare(
      `SELECT r.*, u.name AS user_name, u.email AS user_email
       FROM stego_records r
       JOIN users u ON u.id = r.user_id
       ${whereClause}
       ORDER BY r.id DESC`
    )
    .all(...params);

  return res.json({ records });
});

app.delete("/api/admin/records/:id", requireAuth, requireAdmin, (req, res) => {
  const recordId = parsePositiveInt(req.params.id);
  if (!recordId) {
    return res.status(400).json({ detail: "Invalid record ID." });
  }

  const record = db
    .prepare("SELECT id, operation FROM stego_records WHERE id = ?")
    .get(recordId);
  if (!record) {
    return res.status(404).json({ detail: "Record not found." });
  }

  db.prepare("DELETE FROM stego_records WHERE id = ?").run(recordId);
  logAudit(
    req.user.id,
    "ADMIN_RECORD_DELETE",
    `record:${recordId}`,
    `Admin deleted ${record.operation} record #${recordId}`
  );

  return res.json({ deleted: true });
});

app.put("/api/admin/settings", requireAuth, requireAdmin, (req, res) => {
  const current = getSettingsMap();
  const rawMaxMb =
    req.body?.max_upload_mb !== undefined
      ? Number(req.body.max_upload_mb)
      : Number(current.max_upload_mb);

  if (!Number.isInteger(rawMaxMb) || rawMaxMb < 1 || rawMaxMb > 25) {
    return res
      .status(400)
      .json({ detail: "max_upload_mb must be an integer between 1 and 25." });
  }

  let nextMaintenance = current.maintenance_mode;
  if (req.body?.maintenance_mode !== undefined) {
    const val = String(req.body.maintenance_mode).toLowerCase();
    if (val !== "true" && val !== "false") {
      return res
        .status(400)
        .json({ detail: "maintenance_mode must be 'true' or 'false'." });
    }
    nextMaintenance = val;
  }

  const nextNotice =
    req.body?.site_notice !== undefined
      ? String(req.body.site_notice).trim()
      : current.site_notice;

  if (!nextNotice || nextNotice.length > 300) {
    return res
      .status(400)
      .json({ detail: "site_notice must be between 1 and 300 characters." });
  }

  const upsert = db.prepare(
    `INSERT INTO system_settings (key, value, updated_at)
     VALUES (?, ?, CURRENT_TIMESTAMP)
     ON CONFLICT(key) DO UPDATE SET
       value = excluded.value,
       updated_at = CURRENT_TIMESTAMP`
  );

  upsert.run("max_upload_mb", String(rawMaxMb));
  upsert.run("maintenance_mode", nextMaintenance);
  upsert.run("site_notice", nextNotice);

  logAudit(
    req.user.id,
    "ADMIN_SETTINGS_UPDATE",
    "system_settings",
    `max_upload_mb=${rawMaxMb}, maintenance_mode=${nextMaintenance}`
  );

  return res.json({ settings: getSettingsMap() });
});

app.get("/api/admin/audit-logs", requireAuth, requireAdmin, (req, res) => {
  const search =
    typeof req.query.search === "string" ? req.query.search.trim() : "";

  const conditions = [];
  const params = [];

  if (search) {
    const like = `%${search}%`;
    conditions.push(
      `(a.action LIKE ?
        OR COALESCE(a.target, '') LIKE ?
        OR COALESCE(a.details, '') LIKE ?
        OR COALESCE(u.name, '') LIKE ?
        OR COALESCE(u.email, '') LIKE ?)`
    );
    params.push(like, like, like, like, like);
  }

  const whereClause =
    conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";

  const logs = db
    .prepare(
      `SELECT a.*, u.name AS actor_name, u.email AS actor_email
       FROM audit_logs a
       LEFT JOIN users u ON u.id = a.actor_user_id
       ${whereClause}
       ORDER BY a.id DESC
       LIMIT 100`
    )
    .all(...params);

  return res.json({ logs });
});

// =============================================================================
// Error Handler (Multer & Unexpected)
// =============================================================================
app.use((err, _req, res, _next) => {
  if (err instanceof multer.MulterError && err.code === "LIMIT_FILE_SIZE") {
    return res.status(400).json({
      detail: "Image ka size allowed limit se zyada hai.",
    });
  }
  return res.status(500).json({ detail: err?.message || "Server error." });
});

app.listen(PORT, "127.0.0.1", () => {
  console.log(`Node.js Express backend running on http://127.0.0.1:${PORT}`);
});
