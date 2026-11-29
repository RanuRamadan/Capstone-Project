import { geoparse } from "./geoparsing.js";
import { saveGeoResult } from "./firebase.js";

// Dijalankan di belakang layar setelah laporan tersimpan. Tidak pernah melempar error:
// kegagalan apa pun berakhir sebagai geo_status = 'failed' supaya admin bisa menanganinya manual.
export async function runGeoparsingForReport(id, text, deps = {}) {
  const parse = deps.geoparse ?? geoparse;
  try {
    await saveGeoResult(id, await parse(text));
  } catch (err) {
    console.error(`Geoparsing laporan #${id} gagal:`, err);
    try { await saveGeoResult(id, { status: "failed", reason: "internal_error" }); } catch (_) {}
  }
}