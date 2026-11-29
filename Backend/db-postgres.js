import "dotenv/config";
import pg from "pg";
import fs from "node:fs";

const { Pool } = pg;

if (!process.env.DATABASE_URL) {
    throw new Error("DATABASE_URL belum dikonfigurasi.");
}

const pool = new Pool({
    connectionString: process.env.DATABASE_URL,

    ssl: {
        ca: fs.readFileSync(
            new URL("./supabase-ca.crt", import.meta.url),
            "utf8"
        ),
        rejectUnauthorized: true
    },

    max: 5,
    connectionTimeoutMillis: 30000,
    idleTimeoutMillis: 30000
});

pool.on("error", (error) => {
    console.error("Database error:", error.message);
});

export default pool;