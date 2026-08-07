import express from "express";
import fs from "node:fs";
import path from "node:path";
import { env, loadEnv, usdRate } from "../pipeline/lib/env.js";
import { EXPORT_DIR, LISTINGS_FINAL_JSON, ROOT } from "../pipeline/lib/paths.js";

loadEnv();

const PORT = 3000;
const DIST = path.join(ROOT, "dist");

const app = express();

app.get("/api/config", (_req, res) => {
  res.json({
    googleMapsApiKey: env("GOOGLE_MAPS_API_KEY") ?? null,
    usdRate: usdRate(),
  });
});

app.get("/api/listings", (_req, res) => {
  if (!fs.existsSync(LISTINGS_FINAL_JSON)) {
    res
      .status(503)
      .json({ error: "listings.final.json not built yet — run `npm run pipeline`" });
    return;
  }
  res.sendFile(LISTINGS_FINAL_JSON);
});

app.use(
  "/photos",
  express.static(path.join(EXPORT_DIR, "photos"), {
    immutable: true,
    maxAge: "30d",
  }),
);

app.use(express.static(DIST));

// SPA fallback
app.use((req, res, next) => {
  if (req.method !== "GET" || req.path.startsWith("/api")) {
    next();
    return;
  }
  res.sendFile(path.join(DIST, "index.html"));
});

app.listen(PORT, () => {
  console.log(`Rental report: http://localhost:${PORT}`);
  console.log(
    `  Maps key: ${env("GOOGLE_MAPS_API_KEY") ? "present" : "MISSING (map disabled, geocode falls back)"}`,
  );
});
