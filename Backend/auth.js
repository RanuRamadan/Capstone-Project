import crypto from "node:crypto";
import pool from "./db-postgres.js";

const SESSION_DAYS = 7;

export function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(String(password), salt, 64).toString("hex");
  return `${salt}:${derived}`;
}

export function verifyPassword(password, storedHash) {
  if (!storedHash || !storedHash.includes(":")) return false;
  const [salt, keyHex] = storedHash.split(":");
  const keyBuf = Buffer.from(keyHex, "hex");
  const derivedBuf = crypto.scryptSync(String(password), salt, 64);
  if (keyBuf.length !== derivedBuf.length) return false;
  return crypto.timingSafeEqual(keyBuf, derivedBuf);
}

export function sanitizeUser(user) {
  if (!user) return null;
  return {
    id: user.id,
    username: user.username,
    nama_lengkap: user.nama_lengkap,
    role: user.role,
    wilayah_tugas: user.wilayah_tugas || "",
    no_hp: user.no_hp || "",
    is_active: !!user.is_active,
    created_at: user.created_at,
  };
}

export async function createSession(userId) {
  const token = crypto.randomBytes(32).toString("hex");
  const now = new Date();
  const expires = new Date(now.getTime() + SESSION_DAYS * 24 * 60 * 60 * 1000);
  const fmt = (d) => d.toISOString().slice(0, 19).replace("T", " ");

  await pool.query(`
    INSERT INTO public.sessions (token, user_id, created_at, expires_at)
    VALUES ($1, $2, $3, $4)
  `, [token, userId, fmt(now), fmt(expires)]);

  return { token, expires_at: fmt(expires) };
}

export async function deleteSession(token) {
  if (!token) return;
  await pool.query("DELETE FROM public.sessions WHERE token = $1", [token]);
}

export function extractBearerToken(req) {
  const header = req.headers.authorization || "";
  if (header.startsWith("Bearer ")) {
    return header.slice(7).trim();
  }
  return null;
}

export async function requireAuth(req, res, next) {
  try {
    const token = extractBearerToken(req);
    if (!token) {
      return res.status(401).json({ error: "Sesi tidak ditemukan. Silakan login terlebih dahulu." });
    }

    const nowStr = new Date().toISOString().slice(0, 19).replace("T", " ");
    const { rows: [row] } = await pool.query(`
      SELECT u.*, s.expires_at
      FROM public.sessions s
      JOIN public.users u ON u.id = s.user_id
      WHERE s.token = $1
    `, [token]);

    if (!row || !row.is_active) {
      return res.status(401).json({ error: "Sesi tidak valid atau akun dinonaktifkan." });
    }

    if (row.expires_at < nowStr) {
      await deleteSession(token);
      return res.status(401).json({ error: "Sesi telah berakhir. Silakan login ulang." });
    }

    req.token = token;
    req.user = sanitizeUser(row);
    next();
  } catch (err) {
    console.error("Auth middleware:", err.message);
    return res.status(500).json({ error: "Gagal memvalidasi sesi." });
  }
}

export function requireRole(...allowedRoles) {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({ error: "Belum terautentikasi." });
    }
    if (!allowedRoles.includes(req.user.role)) {
      return res.status(403).json({ error: "Anda tidak memiliki izin untuk mengakses fitur ini." });
    }
    next();
  };
}
