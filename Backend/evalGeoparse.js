// Cek cepat selama pengembangan: node Backend/evalGeoparse.js dataset.csv
// Ekspor sheet dataset kurasi ke CSV (UTF-8). Kolom dipakai: Teks_Bersih, Latitude_Acuan,
// Longitude_Acuan, Ada_Petunjuk_Lokasi, Peran_Data, Presisi_Acuan.
// Peran "Uji" DIBLOKIR di sini (cadangan evaluasi resmi TA-3, cegah data leakage).
import fs from "node:fs";
import { geoparse, haversineM } from "./geoparsing.js";

function parseCsv(s) { // parser RFC4180 minimal
  const rows = []; let row = [], cur = "", q = false;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (q) { if (c === '"') { if (s[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += c; }
    else if (c === '"') q = true;
    else if (c === ",") { row.push(cur); cur = ""; }
    else if (c === "\n") { row.push(cur.replace(/\r$/, "")); rows.push(row); row = []; cur = ""; }
    else cur += c;
  }
  if (cur || row.length) { row.push(cur); rows.push(row); }
  const [h, ...r] = rows;
  return r.map((x) => Object.fromEntries(h.map((k, i) => [k.trim(), (x[i] ?? "").trim()])));
}

const file = process.argv[2];
if (!file) { console.error("Pemakaian: node Backend/evalGeoparse.js dataset.csv"); process.exit(1); }
const rows = parseCsv(fs.readFileSync(file, "utf8")).filter((r) => r.Peran_Data !== "Uji");

const errs = [], byPrec = {}; let negTotal = 0, negFP = 0, failed = 0, n = 0;
for (const r of rows) {
  const out = await geoparse(r.Teks_Bersih || r.Teks_Mentah);
  if (r.Ada_Petunjuk_Lokasi === "Tidak") { negTotal++; if (out.status !== "failed") negFP++; continue; }
  const lat = Number(r.Latitude_Acuan), lng = Number(r.Longitude_Acuan);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue;
  n++;
  if (out.status === "failed") { failed++; console.log(`GAGAL  ${out.reason}  | ${r.Teks_Bersih}`); continue; }
  const d = haversineM(lat, lng, out.lat, out.lng);
  errs.push(d);
  (byPrec[out.precision] ??= []).push(d);
  console.log(`${d.toFixed(0).padStart(6)} m  ${out.precision.padEnd(6)} conf=${out.confidence}  | ${r.Teks_Bersih}`);
}
const pct = (a, t) => (a.length ? `${((100 * a.filter((e) => e <= t).length) / n).toFixed(0)}%` : "-");
const med = (a) => { const s = [...a].sort((x, y) => x - y); return s.length ? s[Math.floor(s.length / 2)].toFixed(0) : "-"; };
console.log(`\nN=${n} (gagal=${failed})  Acc@100m=${pct(errs, 100)}  Acc@500m=${pct(errs, 500)}  median=${med(errs)} m`);
for (const [p, a] of Object.entries(byPrec)) console.log(`  ${p}: n=${a.length}, median=${med(a)} m, <=100m: ${a.filter((e) => e <= 100).length}`);
console.log(`Negatif (tanpa petunjuk): ${negTotal}, salah menandai ada lokasi: ${negFP}`);
