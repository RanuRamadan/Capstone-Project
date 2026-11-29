import express from "express";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import multer from "multer";
import {
  createReport,
  listReports,
  listReportsForPetugas,
  getReportById,
  getReportsByPhone,
  updateReportStatus,
  validateReport,
  assignPetugas,
  startFieldWork,
  submitFieldCompletion,
  verifyCompletion,
  updateReportLocation,
  listVerifiedForMap,
} from "../firebase.js";
import { runGeoparsingForReport } from "../ReportGeo.js";
import { requireAuth, requireRole } from "../auth.js";

const router = express.Router();
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const uploadDir = path.join(__dirname, "..", "uploads");
fs.mkdirSync(uploadDir, { recursive: true });

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, uploadDir),
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname || ".jpg").toLowerCase() || ".jpg";
    cb(null, `bukti-${req.params.id || "report"}-${Date.now()}${ext}`);
  },
});

const upload = multer({
  storage,
  limits: { fileSize: 5 * 1024 * 1024 }, // maks 5 MB
  fileFilter: (_req, file, cb) => {
    if (file.mimetype && file.mimetype.startsWith("image/")) {
      cb(null, true);
    } else {
      cb(new Error("File harus berupa gambar (JPG, PNG, WEBP)."));
    }
  },
});

const VALID_STATUSES = [
  "Menunggu",
  "Tervalidasi",
  "Ditugaskan",
  "Diproses",
  "Menunggu Verifikasi",
  "Selesai",
  "Ditolak",
];

// ====================== PUBLIC (WARGA & PETA) ======================

// POST /api/progress -- warga mengirim laporan
router.post("/", async (req, res) => {
  try {
    const { nomor_hp, kategori, prioritas, instansi, ringkasan, alasan, saran, lokasi } = req.body;
    if (!nomor_hp) {
      return res.status(400).json({ error: "Nomor HP wajib diisi untuk menyimpan laporan." });
    }
    const laporan = await createReport({
      nomor_hp,
      kategori,
      prioritas,
      instansi,
      ringkasan,
      alasan,
      saran,
      lokasi_teks: lokasi,
    });
    res.status(201).json({ success: true, laporan });

    runGeoparsingForReport(laporan.id, lokasi || ringkasan || "");
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: err.message });
  }
});

// GET /api/progress/public/map -- peta publik
router.get("/public/map", async (_req, res) => {
  try {
    res.json({ success: true, data: await listVerifiedForMap() });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: err.message });
  }
});

// ====================== PETUGAS LAPANGAN ======================

// GET /api/progress/my-tasks -- daftar laporan yang ditugaskan ke petugas yang login
router.get("/my-tasks", requireAuth, requireRole("petugas"), async (req, res) => {
  try {
    const data = await listReportsForPetugas(req.user.id);
    res.json({ success: true, data });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: err.message });
  }
});

// PATCH /api/progress/:id/start -- petugas mulai penanganan di lokasi
router.patch("/:id/start", requireAuth, requireRole("petugas"), async (req, res) => {
  try {
    const id = Number(req.params.id);
    const laporan = await startFieldWork(id, {
      petugas: req.user,
      catatan_petugas: req.body?.catatan_petugas || "",
    });
    res.json({ success: true, laporan });
  } catch (err) {
    console.error(err);
    res.status(400).json({ error: err.message });
  }
});

// POST /api/progress/:id/complete -- petugas kirim foto bukti + catatan penyelesaian
router.post("/:id/complete", requireAuth, requireRole("petugas"), (req, res) => {
  upload.single("foto_bukti")(req, res, async (uploadErr) => {
    if (uploadErr) {
      return res.status(400).json({ error: uploadErr.message || "Gagal mengunggah foto." });
    }
    try {
      const id = Number(req.params.id);
      const fotoPath = req.file ? `/uploads/${req.file.filename}` : null;
      const laporan = await submitFieldCompletion(id, {
        petugas: req.user,
        catatan_petugas: req.body?.catatan_petugas || "",
        foto_bukti: fotoPath,
      });
      res.json({ success: true, laporan });
    } catch (err) {
      console.error(err);
      res.status(400).json({ error: err.message });
    }
  });
});

// ====================== ADMIN & DETAIL ======================

// GET /api/progress/detail/:id -- detail 1 laporan + riwayat log
router.get("/detail/:id", requireAuth, async (req, res) => {
  try {
    const id = Number(req.params.id);
    const laporan = await getReportById(id);
    if (!laporan) {
      return res.status(404).json({ error: "Laporan tidak ditemukan." });
    }
    if (req.user.role === "petugas" && laporan.assigned_to !== req.user.id) {
      return res.status(403).json({ error: "Anda tidak memiliki akses ke laporan ini." });
    }
    res.json({ success: true, data: laporan });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: err.message });
  }
});

// GET /api/progress -- semua laporan (khusus Admin)
router.get("/", requireAuth, requireRole("admin"), async (_req, res) => {
  try {
    res.json({ success: true, data: await listReports() });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: err.message });
  }
});

// PATCH /api/progress/:id/validate -- Admin validasi (terima + opsional assign) atau tolak
router.patch("/:id/validate", requireAuth, requireRole("admin"), async (req, res) => {
  try {
    const id = Number(req.params.id);
    const { keputusan, assigned_to, prioritas, catatan_admin, alasan_tolak } = req.body || {};
    if (!["terima", "tolak"].includes(keputusan)) {
      return res.status(400).json({ error: "keputusan harus 'terima' atau 'tolak'." });
    }
    const laporan = await validateReport(id, {
      admin: req.user,
      keputusan,
      assigned_to,
      prioritas,
      catatan_admin,
      alasan_tolak,
    });
    res.json({ success: true, laporan });
  } catch (err) {
    console.error(err);
    res.status(400).json({ error: err.message });
  }
});

// PATCH /api/progress/:id/assign -- Admin tugaskan / ganti petugas lapangan
router.patch("/:id/assign", requireAuth, requireRole("admin"), async (req, res) => {
  try {
    const id = Number(req.params.id);
    const { assigned_to, catatan_admin } = req.body || {};
    if (!assigned_to) {
      return res.status(400).json({ error: "Petugas lapangan wajib dipilih." });
    }
    const laporan = await assignPetugas(id, {
      admin: req.user,
      assigned_to,
      catatan_admin,
    });
    res.json({ success: true, laporan });
  } catch (err) {
    console.error(err);
    res.status(400).json({ error: err.message });
  }
});

// PATCH /api/progress/:id/verify-completion -- Admin verifikasi bukti kerja petugas
router.patch("/:id/verify-completion", requireAuth, requireRole("admin"), async (req, res) => {
  try {
    const id = Number(req.params.id);
    const { disetujui, catatan_admin } = req.body || {};
    if (typeof disetujui !== "boolean") {
      return res.status(400).json({ error: "Field 'disetujui' (boolean) wajib diisi." });
    }
    const laporan = await verifyCompletion(id, {
      admin: req.user,
      disetujui,
      catatan_admin,
    });
    res.json({ success: true, laporan });
  } catch (err) {
    console.error(err);
    res.status(400).json({ error: err.message });
  }
});

// PATCH /api/progress/:id/status -- Admin ubah status manual
router.patch("/:id/status", requireAuth, requireRole("admin"), async (req, res) => {
  try {
    const id = Number(req.params.id);
    const { status, catatan } = req.body || {};
    if (!VALID_STATUSES.includes(status)) {
      return res.status(400).json({ error: `Status harus salah satu dari: ${VALID_STATUSES.join(", ")}` });
    }
    const laporan = await updateReportStatus(id, status, { user: req.user, catatan });
    res.json({ success: true, laporan });
  } catch (err) {
    console.error(err);
    res.status(400).json({ error: err.message });
  }
});

// PATCH /api/progress/:id/location -- Admin geser titik & verifikasi lokasi peta
router.patch("/:id/location", requireAuth, requireRole("admin"), async (req, res) => {
  try {
    const id = Number(req.params.id);
    let { lat, lng, verify } = req.body || {};
    lat = lat == null ? undefined : Number(lat);
    lng = lng == null ? undefined : Number(lng);
    if ((lat !== undefined && !Number.isFinite(lat)) || (lng !== undefined && !Number.isFinite(lng))) {
      return res.status(400).json({ error: "lat/lng harus angka." });
    }
    const laporan = await updateReportLocation(id, {
      lat,
      lng,
      verify: !!verify,
      admin: req.user,
    });
    res.json({ success: true, laporan });
  } catch (err) {
    console.error(err);
    res.status(400).json({ error: err.message });
  }
});

// ====================== PUBLIC RIWAYAT WARGA (WAJIB PALING BAWAH) ======================

router.get("/:nomor_hp", async (req, res) => {
  try {
    res.json({ success: true, data: await getReportsByPhone(req.params.nomor_hp) });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: err.message });
  }
});

export default router;