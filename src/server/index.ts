import express from "express";
import fs from "node:fs";
import path from "node:path";
import type { SourceInfo } from "../shared/types.js";
import { env, loadEnv, usdRate } from "../pipeline/lib/env.js";
import {
  EXTRACT_PROGRESS_JSON,
  LISTINGS_FINAL_JSON,
  ROOT,
  SOURCES_JSON,
} from "../pipeline/lib/paths.js";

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

app.get("/api/progress", (_req, res) => {
  if (!fs.existsSync(EXTRACT_PROGRESS_JSON)) {
    res.json({
      running: false,
      total: 0,
      done: 0,
      failed: 0,
      cacheHits: 0,
      startedAt: null,
      updatedAt: null,
    });
    return;
  }
  res.setHeader("Cache-Control", "no-store");
  res.sendFile(EXTRACT_PROGRESS_JSON);
});

// One photo mount per discovered export: /photos/<sourceId>/<file>
if (fs.existsSync(SOURCES_JSON)) {
  const sources = JSON.parse(
    fs.readFileSync(SOURCES_JSON, "utf8"),
  ) as SourceInfo[];
  for (const s of sources) {
    const dir = path.join(s.path, "photos");
    if (fs.existsSync(dir)) {
      app.use(
        `/photos/${s.id}`,
        express.static(dir, { immutable: true, maxAge: "30d" }),
      );
      console.log(`photos: /photos/${s.id} → ${dir}`);
    }
  }
}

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
