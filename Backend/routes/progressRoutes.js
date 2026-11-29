
import "dotenv/config";
import { waitUntil } from "@vercel/functions";
import os from "node:os";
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


/* ==================================================
   ROUTER & ENVIRONMENT
================================================== */

const router = express.Router();

const __dirname = path.dirname(
  fileURLToPath(import.meta.url)
);

const isVercel = Boolean(process.env.VERCEL);


/* ==================================================
   UPLOAD CONFIGURATION
================================================== */

const uploadDir = isVercel
  ? path.join(os.tmpdir(), "sigap-uploads")
  : path.join(__dirname, "..", "uploads");

fs.mkdirSync(uploadDir, { recursive: true });

const storage = multer.diskStorage({

  destination: (_req, _file, cb) => {
    cb(null, uploadDir);
  },

  filename: (req, file, cb) => {

    const ext =
      path.extname(
        file.originalname || ".jpg"
      ).toLowerCase() || ".jpg";

    cb(
      null,
      `bukti-${req.params.id || "report"}-${Date.now()}${ext}`
    );

  },

});

const upload = multer({

  storage,

  limits: {
    fileSize: 5 * 1024 * 1024,
  },

  fileFilter: (_req, file, cb) => {

    if (
      file.mimetype &&
      file.mimetype.startsWith("image/")
    ) {

      cb(null, true);

    } else {

      cb(
        new Error(
          "File harus berupa gambar (JPG, PNG, WEBP)."
        )
      );

    }

  },

});


/* ==================================================
   VALID REPORT STATUSES
================================================== */

const VALID_STATUSES = [
  "Menunggu",
  "Tervalidasi",
  "Ditugaskan",
  "Diproses",
  "Menunggu Verifikasi",
  "Selesai",
  "Ditolak",
];


/* ==================================================
   PUBLIC — CREATE REPORT

   POST /api/progress
================================================== */

router.post("/", async (req, res) => {

  try {

    const {
      nomor_hp,
      kategori,
      prioritas,
      instansi,
      ringkasan,
      alasan,
      saran,
      lokasi,
    } = req.body || {};


    /* VALIDATION */

    if (!nomor_hp) {

      return res.status(400).json({
        error:
          "Nomor HP wajib diisi untuk menyimpan laporan.",
      });

    }


    /* SAVE REPORT TO SUPABASE */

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


    /* BACKGROUND GEOPARSING */

    const geoTask = runGeoparsingForReport(

      laporan.id,

      lokasi || ringkasan || ""

    ).catch((error) => {

      console.error(
        "Geoparsing error:",
        error
      );

    });


    /* KEEP VERCEL FUNCTION RUNNING */

    if (isVercel) {

      waitUntil(geoTask);

    }


    /* SUCCESS RESPONSE */

    return res.status(201).json({

      success: true,

      laporan,

    });

  } catch (err) {

    console.error(
      "Create report error:",
      err
    );

    return res.status(500).json({

      error: "Gagal menyimpan laporan.",

    });

  }

});


/* ==================================================
   PUBLIC — MAP

   GET /api/progress/public/map
================================================== */

router.get("/public/map", async (_req, res) => {

  try {

    const data = await listVerifiedForMap();

    return res.json({

      success: true,

      data,

    });

  } catch (err) {

    console.error(
      "Public map error:",
      err
    );

    return res.status(500).json({

      error: "Gagal mengambil data peta.",

    });

  }

});


/* ==================================================
   PETUGAS — MY TASKS

   GET /api/progress/my-tasks
================================================== */

router.get(

  "/my-tasks",

  requireAuth,

  requireRole("petugas"),

  async (req, res) => {

    try {

      const data =
        await listReportsForPetugas(
          req.user.id
        );

      return res.json({

        success: true,

        data,

      });

    } catch (err) {

      console.error(
        "Get tasks error:",
        err
      );

      return res.status(500).json({

        error: "Gagal mengambil daftar tugas.",

      });

    }

  }

);


/* ==================================================
   PETUGAS — START FIELD WORK

   PATCH /api/progress/:id/start
================================================== */

router.patch(

  "/:id/start",

  requireAuth,

  requireRole("petugas"),

  async (req, res) => {

    try {

      const id = Number(req.params.id);

      const laporan = await startFieldWork(id, {

        petugas: req.user,

        catatan_petugas:
          req.body?.catatan_petugas || "",

      });

      return res.json({

        success: true,

        laporan,

      });

    } catch (err) {

      console.error(
        "Start field work error:",
        err
      );

      return res.status(400).json({

        error: err.message,

      });

    }

  }

);


/* ==================================================
   PETUGAS — COMPLETE FIELD WORK

   POST /api/progress/:id/complete
================================================== */

router.post(

  "/:id/complete",

  requireAuth,

  requireRole("petugas"),

  (req, res) => {

    upload.single("foto_bukti")(

      req,

      res,

      async (uploadErr) => {

        if (uploadErr) {

          return res.status(400).json({

            error:
              uploadErr.message ||
              "Gagal mengunggah foto.",

          });

        }

        try {

          const id = Number(req.params.id);


          /*
           * Vercel tidak menyediakan penyimpanan
           * foto lokal yang persisten.
           */

          if (isVercel && req.file) {

            await fs.promises
              .unlink(req.file.path)
              .catch(console.error);

            return res.status(503).json({

              error:
                "Upload foto bukti belum tersedia pada versi demo online.",

            });

          }


          /* LOCAL PHOTO PATH */

          const fotoPath = req.file

            ? `/uploads/${req.file.filename}`

            : null;


          /* SUBMIT COMPLETION */

          const laporan =
            await submitFieldCompletion(id, {

              petugas: req.user,

              catatan_petugas:
                req.body?.catatan_petugas || "",

              foto_bukti: fotoPath,

            });

          return res.json({

            success: true,

            laporan,

          });

        } catch (err) {

          console.error(
            "Submit completion error:",
            err
          );

          return res.status(400).json({

            error: err.message,

          });

        }

      }

    );

  }

);


/* ==================================================
   ADMIN & PETUGAS — REPORT DETAIL

   GET /api/progress/detail/:id
================================================== */

router.get(

  "/detail/:id",

  requireAuth,

  async (req, res) => {

    try {

      const id = Number(req.params.id);

      const laporan =
        await getReportById(id);


      /* REPORT NOT FOUND */

      if (!laporan) {

        return res.status(404).json({

          error: "Laporan tidak ditemukan.",

        });

      }


      /* FIELD OFFICER ACCESS CONTROL */

      if (

        req.user.role === "petugas" &&

        laporan.assigned_to !== req.user.id

      ) {

        return res.status(403).json({

          error:
            "Anda tidak memiliki akses ke laporan ini.",

        });

      }

      return res.json({

        success: true,

        data: laporan,

      });

    } catch (err) {

      console.error(
        "Get report detail error:",
        err
      );

      return res.status(500).json({

        error: "Gagal mengambil detail laporan.",

      });

    }

  }

);


/* ==================================================
   ADMIN — ALL REPORTS

   GET /api/progress
================================================== */

router.get(

  "/",

  requireAuth,

  requireRole("admin"),

  async (_req, res) => {

    try {

      const data = await listReports();

      return res.json({

        success: true,

        data,

      });

    } catch (err) {

      console.error(
        "Get reports error:",
        err
      );

      return res.status(500).json({

        error: "Gagal mengambil daftar laporan.",

      });

    }

  }

);


/* ==================================================
   ADMIN — VALIDATE REPORT

   PATCH /api/progress/:id/validate
================================================== */

router.patch(

  "/:id/validate",

  requireAuth,

  requireRole("admin"),

  async (req, res) => {

    try {

      const id = Number(req.params.id);

      const {
        keputusan,
        assigned_to,
        prioritas,
        catatan_admin,
        alasan_tolak,
      } = req.body || {};


      /* VALIDATION */

      if (

        !["terima", "tolak"].includes(
          keputusan
        )

      ) {

        return res.status(400).json({

          error:
            "keputusan harus 'terima' atau 'tolak'.",

        });

      }


      /* UPDATE REPORT */

      const laporan = await validateReport(id, {

        admin: req.user,

        keputusan,

        assigned_to,

        prioritas,

        catatan_admin,

        alasan_tolak,

      });

      return res.json({

        success: true,

        laporan,

      });

    } catch (err) {

      console.error(
        "Validate report error:",
        err
      );

      return res.status(400).json({

        error: err.message,

      });

    }

  }

);


/* ==================================================
   ADMIN — ASSIGN PETUGAS

   PATCH /api/progress/:id/assign
================================================== */

router.patch(

  "/:id/assign",

  requireAuth,

  requireRole("admin"),

  async (req, res) => {

    try {

      const id = Number(req.params.id);

      const {

        assigned_to,

        catatan_admin,

      } = req.body || {};


      /* VALIDATION */

      if (!assigned_to) {

        return res.status(400).json({

          error:
            "Petugas lapangan wajib dipilih.",

        });

      }


      /* ASSIGN FIELD OFFICER */

      const laporan = await assignPetugas(id, {

        admin: req.user,

        assigned_to,

        catatan_admin,

      });

      return res.json({

        success: true,

        laporan,

      });

    } catch (err) {

      console.error(
        "Assign petugas error:",
        err
      );

      return res.status(400).json({

        error: err.message,

      });

    }

  }

);


/* ==================================================
   ADMIN — VERIFY COMPLETION

   PATCH /api/progress/:id/verify-completion
================================================== */

router.patch(

  "/:id/verify-completion",

  requireAuth,

  requireRole("admin"),

  async (req, res) => {

    try {

      const id = Number(req.params.id);

      const {

        disetujui,

        catatan_admin,

      } = req.body || {};


      /* VALIDATION */

      if (typeof disetujui !== "boolean") {

        return res.status(400).json({

          error:
            "Field 'disetujui' (boolean) wajib diisi.",

        });

      }


      /* VERIFY FIELD WORK */

      const laporan =
        await verifyCompletion(id, {

          admin: req.user,

          disetujui,

          catatan_admin,

        });

      return res.json({

        success: true,

        laporan,

      });

    } catch (err) {

      console.error(
        "Verify completion error:",
        err
      );

      return res.status(400).json({

        error: err.message,

      });

    }

  }

);


/* ==================================================
   ADMIN — UPDATE REPORT STATUS

   PATCH /api/progress/:id/status
================================================== */

router.patch(

  "/:id/status",

  requireAuth,

  requireRole("admin"),

  async (req, res) => {

    try {

      const id = Number(req.params.id);

      const {

        status,

        catatan,

      } = req.body || {};


      /* VALIDATE STATUS */

      if (!VALID_STATUSES.includes(status)) {

        return res.status(400).json({

          error:
            `Status harus salah satu dari: ${VALID_STATUSES.join(", ")}`,

        });

      }


      /* UPDATE STATUS */

      const laporan =
        await updateReportStatus(

          id,

          status,

          {

            user: req.user,

            catatan,

          }

        );

      return res.json({

        success: true,

        laporan,

      });

    } catch (err) {

      console.error(
        "Update report status error:",
        err
      );

      return res.status(400).json({

        error: err.message,

      });

    }

  }

);


/* ==================================================
   ADMIN — UPDATE REPORT LOCATION

   PATCH /api/progress/:id/location
================================================== */

router.patch(

  "/:id/location",

  requireAuth,

  requireRole("admin"),

  async (req, res) => {

    try {

      const id = Number(req.params.id);

      let {

        lat,

        lng,

        verify,

      } = req.body || {};


      /* NORMALIZE COORDINATES */

      lat = lat == null

        ? undefined

        : Number(lat);

      lng = lng == null

        ? undefined

        : Number(lng);


      /* VALIDATE COORDINATES */

      if (

        (
          lat !== undefined &&
          !Number.isFinite(lat)
        ) ||

        (
          lng !== undefined &&
          !Number.isFinite(lng)
        )

      ) {

        return res.status(400).json({

          error: "lat/lng harus angka.",

        });

      }


      /* UPDATE LOCATION */

      const laporan =
        await updateReportLocation(id, {

          lat,

          lng,

          verify: !!verify,

          admin: req.user,

        });

      return res.json({

        success: true,

        laporan,

      });

    } catch (err) {

      console.error(
        "Update report location error:",
        err
      );

      return res.status(400).json({

        error: err.message,

      });

    }

  }

);


/* ==================================================
   PUBLIC — REPORT HISTORY

   GET /api/progress/:nomor_hp

   IMPORTANT:
   Route ini harus berada paling bawah.
================================================== */

router.get(

  "/:nomor_hp",

  async (req, res) => {

    /*
     * Nonaktifkan riwayat publik di Vercel
     * sampai autentikasi warga tersedia.
     */

    if (isVercel) {

      return res.status(403).json({

        error:
          "Fitur riwayat laporan belum tersedia pada versi demo online.",

      });

    }

    try {

      const data =
        await getReportsByPhone(
          req.params.nomor_hp
        );

      return res.json({

        success: true,

        data,

      });

    } catch (err) {

      console.error(
        "Report history error:",
        err
      );

      return res.status(500).json({

        error: "Gagal mengambil riwayat laporan.",

      });

    }

  }

);


/* ==================================================
   EXPORT ROUTER
================================================== */

export default router;
