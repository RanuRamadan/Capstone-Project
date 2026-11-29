import Database from "better-sqlite3";
import pool from "./db-postgres.js";
import { fileURLToPath } from "node:url";

const tables = ["users", "laporan", "laporan_logs"];
const allTables = [...tables, "sessions"];

const backupPath = fileURLToPath(
  new URL("./sigap-migration-backup.db", import.meta.url)
);

let sqlite;
let client;

const quote = (name) => `"${name.replaceAll('"', '""')}"`;

async function migrate() {
  try {
    sqlite = new Database(backupPath, {
      readonly: true,
      fileMustExist: true,
    });

    const integrity = sqlite.pragma("integrity_check");

    if (
      integrity.length !== 1 ||
      integrity[0].integrity_check !== "ok"
    ) {
      throw new Error("Backup SQLite tidak valid.");
    }

    client = await pool.connect();

    await client.query("BEGIN");

    await client.query(`
      LOCK TABLE
        public.users,
        public.sessions,
        public.laporan,
        public.laporan_logs
      IN SHARE ROW EXCLUSIVE MODE
    `);

    // Pastikan RLS aktif
    const { rows: security } = await client.query(`
      SELECT tablename, rowsecurity
      FROM pg_tables
      WHERE schemaname = 'public'
      AND tablename = ANY($1::text[])
    `, [allTables]);

    if (
      security.length !== 4 ||
      security.some((row) => !row.rowsecurity)
    ) {
      throw new Error("RLS belum aktif pada semua tabel.");
    }

    // Database hanya diakses melalui backend Express
    const { rows: policies } = await client.query(`
      SELECT tablename, policyname
      FROM pg_policies
      WHERE schemaname = 'public'
      AND tablename = ANY($1::text[])
    `, [allTables]);

    if (policies.length > 0) {
      throw new Error("Periksa kebijakan RLS sebelum migrasi.");
    }

    // Pastikan database tujuan masih kosong
    for (const table of allTables) {
      const { rows } = await client.query(
        `SELECT COUNT(*)::int AS total
         FROM public.${quote(table)}`
      );

      if (rows[0].total !== 0) {
        throw new Error(`Tabel ${table} tidak kosong.`);
      }
    }

    console.log("Memulai migrasi SQLite ke Supabase...");

    const summary = [];

    // Migrasi sesuai urutan relasi tabel
    for (const table of tables) {
      const records = sqlite
        .prepare(`SELECT * FROM ${quote(table)}`)
        .all();

      for (const record of records) {
        const columns = Object.keys(record);
        const values = Object.values(record);

        const placeholders = columns
          .map((_, i) => `$${i + 1}`)
          .join(", ");

        const sql = `
          INSERT INTO public.${quote(table)}
          (${columns.map(quote).join(", ")})
          VALUES (${placeholders})
        `;

        await client.query(sql, values);
      }

      // Verifikasi jumlah data
      const { rows } = await client.query(`
        SELECT COUNT(*)::int AS total,
               COALESCE(MAX(id), 0) AS max_id
        FROM public.${quote(table)}
      `);

      if (rows[0].total !== records.length) {
        throw new Error(`Jumlah data ${table} tidak sesuai.`);
      }

      // Sesuaikan auto-increment ID
      const nextId = Number(rows[0].max_id) + 1;

      await client.query(`
        ALTER TABLE public.${quote(table)}
        ALTER COLUMN id RESTART WITH ${nextId}
      `);

      summary.push({
        tabel: table,
        sqlite: records.length,
        supabase: rows[0].total,
        status: "OK",
      });
    }

    await client.query("COMMIT");

    console.log("Migrasi berhasil!");
    console.table(summary);

    console.log("Session lama tidak dimigrasikan.");

  } catch (error) {
    if (client) {
      await client.query("ROLLBACK").catch(() => {});
    }

    console.error("Migrasi gagal:", error.message);
    process.exitCode = 1;

  } finally {
    if (sqlite) sqlite.close();
    if (client) client.release();
    await pool.end();
  }
}

migrate();