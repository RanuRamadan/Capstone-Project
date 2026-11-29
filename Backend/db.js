import Database from "better-sqlite3";
import crypto from "node:crypto";
import path from "path";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const db = new Database(path.join(__dirname, "sigap.db"));
db.pragma("journal_mode = WAL");
db.pragma("foreign_keys = ON");

db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    username TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    nama_lengkap TEXT NOT NULL,
    role TEXT NOT NULL CHECK (role IN ('admin', 'petugas')),
    wilayah_tugas TEXT DEFAULT '',
    no_hp TEXT DEFAULT '',
    is_active INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
  );

  CREATE TABLE IF NOT EXISTS sessions (
    token TEXT PRIMARY KEY,
    user_id INTEGER NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime')),
    expires_at TEXT NOT NULL,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS laporan (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    nomor_hp TEXT NOT NULL,
    kategori TEXT,
    prioritas TEXT,
    instansi TEXT,
    ringkasan TEXT,
    alasan TEXT,
    saran TEXT,
    status TEXT NOT NULL DEFAULT 'Menunggu',
    created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
  );

  CREATE TABLE IF NOT EXISTS laporan_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    laporan_id INTEGER NOT NULL,
    user_id INTEGER,
    actor_name TEXT,
    actor_role TEXT,
    aksi TEXT NOT NULL,
    status_sebelum TEXT,
    status_sesudah TEXT,
    catatan TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime')),
    FOREIGN KEY (laporan_id) REFERENCES laporan(id) ON DELETE CASCADE
  );
`);

// Migrasi aman: menambah kolom geoparsing & workflow Admin/Petugas tanpa menghapus data lama.
const have = new Set(db.prepare("PRAGMA table_info(laporan)").all().map((c) => c.name));
const add = (name, def) => {
  if (!have.has(name)) db.exec(`ALTER TABLE laporan ADD COLUMN ${name} ${def}`);
};

// Kolom geoparsing
add("lokasi_teks", "TEXT");
add("lat", "REAL");
add("lng", "REAL");
add("lat_auto", "REAL");
add("lng_auto", "REAL");
add("geo_status", "TEXT DEFAULT 'failed'");
add("geo_precision", "TEXT");
add("geo_confidence", "REAL");
add("needs_pin_check", "INTEGER DEFAULT 0");
add("geo_matched_name", "TEXT");
add("geo_reason", "TEXT");
add("geo_extraction", "TEXT");

// Kolom workflow Admin & Petugas Lapangan
add("assigned_to", "INTEGER");
add("validated_by", "INTEGER");
add("validated_at", "TEXT");
add("catatan_admin", "TEXT");
add("alasan_tolak", "TEXT");
add("catatan_petugas", "TEXT");
add("foto_bukti", "TEXT");

// Seed akun awal otomatis jika tabel users masih kosong
function hashInitialPassword(password) {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(password, salt, 64).toString("hex");
  return `${salt}:${derived}`;
}

const userCount = db.prepare("SELECT COUNT(*) AS total FROM users").get().total;
if (userCount === 0) {
  const insertUser = db.prepare(`
    INSERT INTO users (username, password_hash, nama_lengkap, role, wilayah_tugas, no_hp)
    VALUES (?, ?, ?, ?, ?, ?)
  `);

  insertUser.run("admin", hashInitialPassword("admin123"), "Admin SIGAP Kota", "admin", "Jakarta Barat (Pusat)", "08110000001");
  insertUser.run("petugas1", hashInitialPassword("123456"), "Budi Santoso", "petugas", "Cengkareng & Kalideres", "08120000001");
  insertUser.run("petugas2", hashInitialPassword("123456"), "Andi Pratama", "petugas", "Grogol & Kebon Jeruk", "08120000002");
  console.log("Seed akun default SIGAP-KOTA selesai (admin, petugas1, petugas2).");
}

export default db;