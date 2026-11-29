import dns from "node:dns";
dns.setDefaultResultOrder("ipv4first");

import express from "express";
import cors from "cors";
import dotenv from "dotenv";
import path from "node:path";
import { fileURLToPath } from "node:url";

import authRoutes from "./routes/authRoutes.js";
import chatRoutes from "./routes/chatRoutes.js";
import geoRoutes from "./routes/geoRoutes.js";
import progressRoutes from "./routes/progressRoutes.js";

dotenv.config();

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();

app.use(cors());
app.use(express.json());

// REST API
app.use("/api/auth", authRoutes);
app.use("/api/chat", chatRoutes);
app.use("/api/progress", progressRoutes);
app.use("/api/geoparse", geoRoutes);

// Health check
app.get("/api/health", (req, res) => {
  res.json({ status: "ok" });
});

// Penyimpanan foto lokal sementara
app.use("/uploads", express.static(
  path.join(__dirname, "uploads")
));

// Frontend
app.use(express.static(
  path.join(__dirname, "../Frontend")
));

const PORT = process.env.PORT || 3000;

app.listen(PORT, "0.0.0.0", () => {
  console.log(`SIGAP-KOTA running on ${PORT}`);
});