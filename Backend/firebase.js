import pool from "./db-postgres.js";

// Queries use PostgreSQL parameters. A transaction client is passed explicitly
// so each report change and its audit log commit or roll back together.
async function one(client, sql, params = []) {
  const { rows } = await client.query(sql, params);
  return rows[0] ?? null;
}

async function many(client, sql, params = []) {
  const { rows } = await client.query(sql, params);
  return rows;
}

async function withTransaction(work) {
  const client = await pool.connect();
  let releaseError;
  try {
    await client.query("BEGIN");
    const result = await work(client);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    try {
      await client.query("ROLLBACK");
    } catch (rollbackError) {
      releaseError = rollbackError;
    }
    throw error;
  } finally {
    client.release(releaseError);
  }
}

function nowString() {
  return new Date().toISOString().slice(0, 19).replace("T", " ");
}

function normalizeReport(row) {
  if (!row) return null;
  return { ...row, needs_pin_check: !!row.needs_pin_check };
}

const REPORT_SELECT = `
  SELECT
    l.*,
    p.nama_lengkap AS petugas_nama,
    p.username AS petugas_username,
    p.wilayah_tugas AS petugas_wilayah,
    p.no_hp AS petugas_hp,
    v.nama_lengkap AS validator_nama
  FROM laporan l
  LEFT JOIN users p ON p.id = l.assigned_to
  LEFT JOIN users v ON v.id = l.validated_by
`;

async function recordLog(client, { laporan_id, user, aksi, status_sebelum, status_sesudah, catatan = "" }) {
  (await client.query(`
    INSERT INTO laporan_logs (
      laporan_id, user_id, actor_name, actor_role, aksi, status_sebelum, status_sesudah, catatan, created_at
    ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
  `, [laporan_id, user?.id ?? null, user?.nama_lengkap || "Sistem", user?.role || "system", aksi, status_sebelum ?? null, status_sesudah ?? null, catatan || "", nowString()]));
}

export async function createReport(input) {
  return withTransaction(async (client) => {
    const now = nowString();
    const result = (await one(client, `
      INSERT INTO laporan (
        nomor_hp, kategori, prioritas, instansi, ringkasan, alasan, saran,
        lokasi_teks, geo_status, status, created_at, updated_at
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'processing', 'Menunggu', $9, $10)
     RETURNING id`, [input.nomor_hp || "", input.kategori || "", input.prioritas || "", input.instansi || "", input.ringkasan || "", input.alasan || "", input.saran || "", input.lokasi_teks || "", now, now]));

    const created = normalizeReport(
      (await one(client, `${REPORT_SELECT} WHERE l.id = $1`, [result.id]))
    );
    await recordLog(client, {
      laporan_id: created.id,
      aksi: "Laporan Masuk",
      status_sebelum: null,
      status_sesudah: "Menunggu",
      catatan: "Laporan diterima dari warga melalui SIGAP AI.",
    });
    return created;
  });
}

export async function listReports() {
  return (await many(pool, `${REPORT_SELECT} ORDER BY l.created_at DESC, l.id DESC`, []))
    .map(normalizeReport);
}

export async function listReportsForPetugas(petugasId) {
  return (await many(pool, `
      ${REPORT_SELECT}
      WHERE l.assigned_to = $1
      ORDER BY
        CASE l.status
          WHEN 'Ditugaskan' THEN 1
          WHEN 'Diproses' THEN 2
          WHEN 'Menunggu Verifikasi' THEN 3
          WHEN 'Selesai' THEN 4
          ELSE 5
        END,
        l.updated_at DESC, l.id DESC
    `, [petugasId]))
    .map(normalizeReport);
}

export async function getReportById(id, client = pool) {
  const row = normalizeReport((await one(client, `${REPORT_SELECT} WHERE l.id = $1`, [id])));
  if (!row) return null;
  const logs = (await many(client, "SELECT * FROM laporan_logs WHERE laporan_id = $1 ORDER BY created_at ASC, id ASC", [id]));
  return { ...row, logs };
}

export async function getReportsByPhone(nomorHp) {
  return (await many(pool, `${REPORT_SELECT} WHERE l.nomor_hp = $1 ORDER BY l.created_at DESC, l.id DESC`, [nomorHp]))
    .map(normalizeReport);
}

export async function updateReportStatus(id, status, { user = null, catatan = "" } = {}) {
  return withTransaction(async (client) => {
    const row = (await one(client, "SELECT * FROM laporan WHERE id = $1 FOR UPDATE", [id]));
    if (!row) throw new Error("Laporan tidak ditemukan.");

    const now = nowString();
    (await client.query(`
      UPDATE laporan
      SET status = $1, catatan_admin = COALESCE(NULLIF($2, ''), catatan_admin), updated_at = $3
      WHERE id = $4
    `, [status, catatan, now, id]));

    await recordLog(client, {
      laporan_id: id,
      user,
      aksi: "Ubah Status",
      status_sebelum: row.status,
      status_sesudah: status,
      catatan,
    });

    return getReportById(id, client);
  });
}

// Admin: Validasi laporan masuk (terima + opsional langsung tugaskan, atau tolak)
export async function validateReport(id, { admin, keputusan, assigned_to, prioritas, catatan_admin, alasan_tolak }) {
  return withTransaction(async (client) => {
    const row = (await one(client, "SELECT * FROM laporan WHERE id = $1 FOR UPDATE", [id]));
    if (!row) throw new Error("Laporan tidak ditemukan.");

    const now = nowString();

    if (keputusan === "tolak") {
      const alasan = String(alasan_tolak || "").trim();
      if (!alasan) throw new Error("Alasan penolakan wajib diisi.");

      (await client.query(`
        UPDATE laporan
        SET status = 'Ditolak',
            assigned_to = NULL,
            validated_by = $1,
            validated_at = $2,
            alasan_tolak = $3,
            catatan_admin = $4,
            updated_at = $5
        WHERE id = $6
      `, [admin.id, now, alasan, catatan_admin || "", now, id]));

      await recordLog(client, {
        laporan_id: id,
        user: admin,
        aksi: "Laporan Ditolak",
        status_sebelum: row.status,
        status_sesudah: "Ditolak",
        catatan: alasan,
      });

      return getReportById(id, client);
    }

    let petugasId = null;
    let petugasNama = "";
    if (assigned_to !== undefined && assigned_to !== null && assigned_to !== "") {
      petugasId = Number(assigned_to);
      const petugas = (await one(client, "SELECT id, nama_lengkap, role, is_active FROM users WHERE id = $1", [petugasId]));
      if (!petugas || petugas.role !== "petugas" || !petugas.is_active) {
        throw new Error("Petugas lapangan yang dipilih tidak valid atau nonaktif.");
      }
      petugasNama = petugas.nama_lengkap;
    }

    const nextStatus = petugasId ? "Ditugaskan" : "Tervalidasi";
    const nextPrioritas = prioritas || row.prioritas;

    (await client.query(`
      UPDATE laporan
      SET status = $1,
          prioritas = $2,
          assigned_to = $3,
          validated_by = $4,
          validated_at = $5,
          alasan_tolak = NULL,
          catatan_admin = $6,
          updated_at = $7
      WHERE id = $8
    `, [nextStatus, nextPrioritas, petugasId, admin.id, now, catatan_admin || row.catatan_admin || "", now, id]));

    await recordLog(client, {
      laporan_id: id,
      user: admin,
      aksi: petugasId ? "Validasi & Tugaskan Petugas" : "Validasi Laporan",
      status_sebelum: row.status,
      status_sesudah: nextStatus,
      catatan: petugasId
        ? `Ditugaskan ke ${petugasNama}.${catatan_admin ? " Catatan: " + catatan_admin : ""}`
        : catatan_admin || "Laporan dinyatakan valid oleh Admin.",
    });

    return getReportById(id, client);
  });
}

// Admin: Tugaskan / ganti petugas lapangan
export async function assignPetugas(id, { admin, assigned_to, catatan_admin }) {
  return withTransaction(async (client) => {
    const row = (await one(client, "SELECT * FROM laporan WHERE id = $1 FOR UPDATE", [id]));
    if (!row) throw new Error("Laporan tidak ditemukan.");
    if (["Selesai", "Ditolak"].includes(row.status)) {
      throw new Error("Laporan yang sudah selesai atau ditolak tidak dapat ditugaskan ulang.");
    }

    const petugasId = Number(assigned_to);
    const petugas = (await one(client, "SELECT id, nama_lengkap, role, is_active FROM users WHERE id = $1", [petugasId]));
    if (!petugas || petugas.role !== "petugas" || !petugas.is_active) {
      throw new Error("Petugas lapangan tidak valid atau sedang nonaktif.");
    }

    const now = nowString();
    const nextStatus = ["Menunggu", "Tervalidasi"].includes(row.status) ? "Ditugaskan" : row.status;

    (await client.query(`
      UPDATE laporan
      SET assigned_to = $1,
          status = $2,
          validated_by = COALESCE(validated_by, $3),
          validated_at = COALESCE(validated_at, $4),
          catatan_admin = COALESCE(NULLIF($5, ''), catatan_admin),
          updated_at = $6
      WHERE id = $7
    `, [petugasId, nextStatus, admin.id, now, catatan_admin || "", now, id]));

    await recordLog(client, {
      laporan_id: id,
      user: admin,
      aksi: "Penugasan Petugas",
      status_sebelum: row.status,
      status_sesudah: nextStatus,
      catatan: `Ditugaskan ke ${petugas.nama_lengkap}.${catatan_admin ? " " + catatan_admin : ""}`,
    });

    return getReportById(id, client);
  });
}

// Petugas Lapangan: Mulai penanganan di lokasi
export async function startFieldWork(id, { petugas, catatan_petugas = "" }) {
  return withTransaction(async (client) => {
    const row = (await one(client, "SELECT * FROM laporan WHERE id = $1 FOR UPDATE", [id]));
    if (!row) throw new Error("Laporan tidak ditemukan.");
    if (row.assigned_to !== petugas.id) {
      throw new Error("Laporan ini tidak ditugaskan kepada Anda.");
    }
    if (!["Ditugaskan", "Diproses"].includes(row.status)) {
      throw new Error(`Laporan berstatus '${row.status}' tidak bisa dimulai.`);
    }

    const now = nowString();
    (await client.query(`
      UPDATE laporan
      SET status = 'Diproses',
          catatan_petugas = COALESCE(NULLIF($1, ''), catatan_petugas),
          updated_at = $2
      WHERE id = $3
    `, [catatan_petugas, now, id]));

    await recordLog(client, {
      laporan_id: id,
      user: petugas,
      aksi: "Mulai Penanganan Lapangan",
      status_sebelum: row.status,
      status_sesudah: "Diproses",
      catatan: catatan_petugas || "Petugas tiba dan mulai menangani di lokasi.",
    });

    return getReportById(id, client);
  });
}

// Petugas Lapangan: Submit foto bukti & catatan selesai -> Menunggu Verifikasi Admin
export async function submitFieldCompletion(id, { petugas, catatan_petugas = "", foto_bukti = null }) {
  return withTransaction(async (client) => {
    const row = (await one(client, "SELECT * FROM laporan WHERE id = $1 FOR UPDATE", [id]));
    if (!row) throw new Error("Laporan tidak ditemukan.");
    if (row.assigned_to !== petugas.id) {
      throw new Error("Laporan ini tidak ditugaskan kepada Anda.");
    }
    if (!["Ditugaskan", "Diproses", "Menunggu Verifikasi"].includes(row.status)) {
      throw new Error(`Laporan berstatus '${row.status}' tidak dapat dikirim bukti penyelesaian.`);
    }

    const finalPhoto = foto_bukti || row.foto_bukti;
    if (!finalPhoto) {
      throw new Error("Foto bukti penanganan wajib diunggah.");
    }

    const now = nowString();
    (await client.query(`
      UPDATE laporan
      SET status = 'Menunggu Verifikasi',
          catatan_petugas = $1,
          foto_bukti = $2,
          updated_at = $3
      WHERE id = $4
    `, [catatan_petugas || row.catatan_petugas || "", finalPhoto, now, id]));

    await recordLog(client, {
      laporan_id: id,
      user: petugas,
      aksi: "Kirim Bukti Penyelesaian",
      status_sebelum: row.status,
      status_sesudah: "Menunggu Verifikasi",
      catatan: catatan_petugas || "Petugas mengunggah foto bukti perbaikan.",
    });

    return getReportById(id, client);
  });
}

// Admin: Verifikasi akhir bukti perbaikan dari Petugas (setujui -> Selesai, atau revisi -> Diproses)
export async function verifyCompletion(id, { admin, disetujui, catatan_admin = "" }) {
  return withTransaction(async (client) => {
    const row = (await one(client, "SELECT * FROM laporan WHERE id = $1 FOR UPDATE", [id]));
    if (!row) throw new Error("Laporan tidak ditemukan.");

    const now = nowString();
    const nextStatus = disetujui ? "Selesai" : "Diproses";

    (await client.query(`
      UPDATE laporan
      SET status = $1,
          catatan_admin = COALESCE(NULLIF($2, ''), catatan_admin),
          updated_at = $3
      WHERE id = $4
    `, [nextStatus, catatan_admin, now, id]));

    await recordLog(client, {
      laporan_id: id,
      user: admin,
      aksi: disetujui ? "Verifikasi Selesai" : "Minta Revisi Lapangan",
      status_sebelum: row.status,
      status_sesudah: nextStatus,
      catatan: catatan_admin || (disetujui ? "Bukti perbaikan disetujui Admin." : "Admin meminta perbaikan ulang di lapangan."),
    });

    return getReportById(id, client);
  });
}

// Hasil geoparsing otomatis (dipanggil di belakang layar oleh ReportGeo.js)
export async function saveGeoResult(id, g) {
  (await pool.query(`
    UPDATE laporan SET
      geo_status = $1, lat = $2, lng = $3, lat_auto = $4, lng_auto = $5,
      geo_precision = $6, geo_confidence = $7, needs_pin_check = $8,
      geo_matched_name = $9, geo_reason = $10, geo_extraction = $11, updated_at = $12
    WHERE id = $13
  `, [g.status, g.lat ?? null, g.lng ?? null, g.lat ?? null, g.lng ?? null, g.precision ?? null, g.confidence ?? null, g.needs_pin_check ? 1 : 0, g.matched_name ?? null, g.reason ?? null, g.extraction ? JSON.stringify(g.extraction) : null, nowString(), id]));
}

// Admin: geser titik dan/atau setujui. verify=true -> tampil di peta publik.
export async function updateReportLocation(id, { lat, lng, verify, admin = null }) {
  return withTransaction(async (client) => {
    const row = (await one(client, "SELECT * FROM laporan WHERE id = $1 FOR UPDATE", [id]));
    if (!row) throw new Error("Laporan tidak ditemukan.");
    const newLat = lat ?? row.lat;
    const newLng = lng ?? row.lng;
    if (verify && (newLat == null || newLng == null)) {
      throw new Error("Tidak bisa verifikasi tanpa titik lokasi.");
    }

    (await client.query("UPDATE laporan SET lat = $1, lng = $2, geo_status = $3, updated_at = $4 WHERE id = $5", [newLat, newLng, verify ? "verified" : row.geo_status, nowString(), id]));

    if (verify) {
      await recordLog(client, {
        laporan_id: id,
        user: admin,
        aksi: "Verifikasi Titik Lokasi",
        status_sebelum: row.status,
        status_sesudah: row.status,
        catatan: `Koordinat diverifikasi pada (${Number(newLat).toFixed(6)}, ${Number(newLng).toFixed(6)}).`,
      });
    }

    return normalizeReport((await one(client, `${REPORT_SELECT} WHERE l.id = $1`, [id])));
  });
}

// Peta publik: hanya laporan terverifikasi, tanpa nomor HP.
export async function listVerifiedForMap() {
  return (await many(pool, `
    SELECT id, kategori, prioritas, ringkasan, status, lat, lng, created_at
    FROM laporan
    WHERE geo_status = 'verified' AND lat IS NOT NULL AND lng IS NOT NULL
    ORDER BY created_at DESC
  `, []));
}
