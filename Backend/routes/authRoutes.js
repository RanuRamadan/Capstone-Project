import express from "express";
import pool from "../db-postgres.js";
import {
  hashPassword,
  verifyPassword,
  sanitizeUser,
  createSession,
  deleteSession,
  extractBearerToken,
  requireAuth,
  requireRole,
} from "../auth.js";

const router = express.Router();

// POST /api/auth/login -- 1 endpoint login untuk Admin & Petugas Lapangan
router.post("/login", async (req, res) => {
  try {
    const username = String(req.body?.username || "").trim().toLowerCase();
    const password = String(req.body?.password || "");

    if (!username || !password) {
      return res.status(400).json({ error: "Username dan password wajib diisi." });
    }

    const { rows: [user] } = await pool.query(
      "SELECT * FROM public.users WHERE lower(username) = $1", [username]
    );
    if (!user || !verifyPassword(password, user.password_hash)) {
      return res.status(401).json({ error: "Username atau password salah." });
    }

    if (!user.is_active) {
      return res.status(403).json({ error: "Akun Anda sedang dinonaktifkan oleh Admin." });
    }

    const session = await createSession(user.id);
    res.json({
      success: true,
      token: session.token,
      expires_at: session.expires_at,
      user: sanitizeUser(user),
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Gagal memproses login." });
  }
});

// POST /api/auth/logout
router.post("/logout", async (req, res) => {
  try {
    const token = extractBearerToken(req);
    if (token) await deleteSession(token);
    res.json({ success: true });
  } catch (err) {
    console.error(err.message);
    res.status(500).json({ error: "Gagal memproses logout." });
  }
});

// GET /api/auth/me -- cek sesi aktif
router.get("/me", requireAuth, (req, res) => {
  res.json({ success: true, user: req.user });
});

// GET /api/auth/petugas -- daftar petugas lapangan + jumlah tugas aktif (khusus Admin)
router.get("/petugas", requireAuth, requireRole("admin"), async (req, res) => {
  try {
    const { rows } = await pool.query(`
      SELECT
        u.id, u.username, u.nama_lengkap, u.role, u.wilayah_tugas, u.no_hp, u.is_active, u.created_at,
        SUM(CASE WHEN l.status IN ('Ditugaskan', 'Diproses', 'Menunggu Verifikasi') THEN 1 ELSE 0 END) AS tugas_aktif,
        SUM(CASE WHEN l.status = 'Selesai' THEN 1 ELSE 0 END) AS tugas_selesai
      FROM public.users u
      LEFT JOIN public.laporan l ON l.assigned_to = u.id
      WHERE u.role = 'petugas'
      GROUP BY u.id, u.username, u.nama_lengkap, u.role, u.wilayah_tugas, u.no_hp, u.is_active, u.created_at
      ORDER BY u.is_active DESC, u.nama_lengkap ASC
    `);

    res.json({
      success: true,
      data: rows.map((r) => ({
        ...r,
        is_active: !!r.is_active,
        tugas_aktif: Number(r.tugas_aktif || 0),
        tugas_selesai: Number(r.tugas_selesai || 0),
      })),
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Gagal memproses permintaan." });
  }
});

// POST /api/auth/petugas -- tambah akun petugas lapangan baru (khusus Admin)
router.post("/petugas", requireAuth, requireRole("admin"), async (req, res) => {
  try {
    const username = String(req.body?.username || "").trim().toLowerCase();
    const password = String(req.body?.password || "");
    const nama_lengkap = String(req.body?.nama_lengkap || "").trim();
    const wilayah_tugas = String(req.body?.wilayah_tugas || "").trim();
    const no_hp = String(req.body?.no_hp || "").trim();

    if (!username || !password || !nama_lengkap) {
      return res.status(400).json({ error: "Username, password, dan nama lengkap wajib diisi." });
    }
    if (password.length < 6) {
      return res.status(400).json({ error: "Password minimal 6 karakter." });
    }

    const { rows: [exists] } = await pool.query(
      "SELECT id FROM public.users WHERE lower(username) = $1", [username]
    );
    if (exists) {
      return res.status(409).json({ error: "Username sudah digunakan." });
    }

    const { rows: [created] } = await pool.query(`
      INSERT INTO public.users (username, password_hash, nama_lengkap, role, wilayah_tugas, no_hp)
      VALUES ($1, $2, $3, 'petugas', $4, $5)
      RETURNING *
    `, [username, hashPassword(password), nama_lengkap, wilayah_tugas, no_hp]);
    res.status(201).json({ success: true, data: sanitizeUser(created) });
  } catch (err) {
    if (err.code === "23505") {
      return res.status(409).json({ error: "Username sudah digunakan." });
    }
    console.error(err);
    res.status(500).json({ error: "Gagal memproses permintaan." });
  }
});

// PATCH /api/auth/petugas/:id -- ubah data atau aktif/nonaktif petugas (khusus Admin)
router.patch("/petugas/:id", requireAuth, requireRole("admin"), async (req, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id < 1 || id > 2147483647) {
      return res.status(400).json({ error: "ID petugas tidak valid." });
    }
    const { rows: [existing] } = await pool.query(
      "SELECT * FROM public.users WHERE id = $1 AND role = 'petugas'", [id]
    );
    if (!existing) {
      return res.status(404).json({ error: "Petugas tidak ditemukan." });
    }

    const nama_lengkap = req.body?.nama_lengkap !== undefined
      ? String(req.body.nama_lengkap).trim() || existing.nama_lengkap
      : existing.nama_lengkap;
    const wilayah_tugas = req.body?.wilayah_tugas !== undefined
      ? String(req.body.wilayah_tugas).trim()
      : existing.wilayah_tugas;
    const no_hp = req.body?.no_hp !== undefined
      ? String(req.body.no_hp).trim()
      : existing.no_hp;
    const is_active = req.body?.is_active !== undefined
      ? (req.body.is_active ? 1 : 0)
      : existing.is_active;

    let password_hash = existing.password_hash;
    if (req.body?.password) {
      if (String(req.body.password).length < 6) {
        return res.status(400).json({ error: "Password baru minimal 6 karakter." });
      }
      password_hash = hashPassword(req.body.password);
    }

    // Satu statement atomik: ubah akun sekaligus cabut sesi jika dinonaktifkan
    // atau password diubah.
    const { rows: [updated] } = await pool.query(`
      WITH updated AS (
        UPDATE public.users
        SET nama_lengkap = $1, wilayah_tugas = $2, no_hp = $3,
            is_active = $4, password_hash = $5
        WHERE id = $6 AND role = 'petugas'
        RETURNING *
      ), revoked AS (
        DELETE FROM public.sessions
        WHERE user_id IN (SELECT id FROM updated)
          AND ($4::integer = 0 OR $7::boolean)
      )
      SELECT * FROM updated
    `, [nama_lengkap, wilayah_tugas, no_hp, is_active, password_hash, id,
        password_hash !== existing.password_hash]);
    if (!updated) {
      return res.status(404).json({ error: "Petugas tidak ditemukan." });
    }
    res.json({ success: true, data: sanitizeUser(updated) });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Gagal memproses permintaan." });
  }
});

export default router;
