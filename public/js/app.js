
import "dotenv/config";

import dns from "node:dns";
import express from "express";
import cors from "cors";
import path from "node:path";
import { fileURLToPath } from "node:url";

import authRoutes from "./Backend/routes/authRoutes.js";
import chatRoutes from "./Backend/routes/chatRoutes.js";
import geoRoutes from "./Backend/routes/geoRoutes.js";
import progressRoutes from "./Backend/routes/progressRoutes.js";

dns.setDefaultResultOrder("ipv4first");

const __dirname = path.dirname(
    fileURLToPath(import.meta.url)
);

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
    res.json({
        status: "ok"
    });
});

// Local uploads
app.use("/uploads", express.static(
    path.join(__dirname, "Backend", "uploads")
));

// Frontend untuk localhost
app.use(express.static(
    path.join(__dirname, "public")
));

// Export Express untuk Vercel
export default app;
