import express from "express";
import { geoparse } from "../geoparsing.js";

const router = express.Router();

// POST /api/geoparse  { "text": "Aspal rusak depan Stasiun Kalideres" }
router.post("/", async (req, res) => {
  const { text } = req.body ?? {};
  if (typeof text !== "string" || !text.trim() || text.length > 1000) {
    return res.status(400).json({ error: "text wajib diisi (maks 1000 karakter)." });
  }
  try {
    res.json(await geoparse(text));
  } catch (err) {
    console.error(err);
    res.status(500).json({ status: "failed", reason: "internal_error" });
  }
});

export default router;
