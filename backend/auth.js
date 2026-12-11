import jwt from "jsonwebtoken";
import { db } from "./db.js";

const JWT_SECRET =
  process.env.JWT_SECRET || "cs301l-stego-studio-dev-secret-2026";
const TOKEN_EXPIRY = "7d";

export function signToken(user) {
  return jwt.sign(
    {
      sub: user.id,
      email: user.email,
      role: user.role,
    },
    JWT_SECRET,
    { expiresIn: TOKEN_EXPIRY }
  );
}

export function logAudit(actorUserId, action, target = null, details = null) {
  db.prepare(
    `INSERT INTO audit_logs (actor_user_id, action, target, details)
     VALUES (?, ?, ?, ?)`
  ).run(actorUserId ?? null, action, target, details);
}

export function requireAuth(req, res, next) {
  const authHeader = req.headers.authorization || "";
  if (!authHeader.startsWith("Bearer ")) {
    return res.status(401).json({ detail: "Authentication required." });
  }

  const token = authHeader.slice(7).trim();
  if (!token) {
    return res.status(401).json({ detail: "Authentication required." });
  }

  let payload;
  try {
    payload = jwt.verify(token, JWT_SECRET);
  } catch {
    return res.status(401).json({ detail: "Invalid or expired session token." });
  }

  const user = db
    .prepare(
      `SELECT id, name, email, role, status, created_at, last_login_at
       FROM users WHERE id = ?`
    )
    .get(payload.sub);

  if (!user) {
    return res.status(401).json({ detail: "User account not found." });
  }

  if (user.status === "suspended") {
    return res.status(403).json({
      detail: "Your account has been suspended. Contact an administrator.",
    });
  }

  req.user = user;
  return next();
}

export function requireAdmin(req, res, next) {
  if (!req.user || req.user.role !== "admin") {
    return res.status(403).json({ detail: "Admin privileges required." });
  }
  return next();
}
