import pool from "./db-postgres.js";

try {
    const result = await pool.query(`
        SELECT current_database(), current_timestamp
    `);

    console.log("Koneksi Supabase berhasil!");
    console.table(result.rows);

    const tables = await pool.query(`
        SELECT table_name
        FROM information_schema.tables
        WHERE table_schema = 'public'
        ORDER BY table_name
    `);

    console.log("Daftar tabel:");
    console.table(tables.rows);

} catch (error) {
    console.error("Koneksi gagal:", error.message);
    process.exitCode = 1;
} finally {
    await pool.end();
}