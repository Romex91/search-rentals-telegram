import express from "express";
import fs from "node:fs";
import path from "node:path";
import type { SourceInfo } from "../shared/types.js";
import { SyncManager } from "./sync.js";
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
      .json({ error: "данные ещё синхронизируются — подождите несколько секунд" });
    return;
  }
  res.setHeader("Cache-Control", "no-store");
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

const sync = new SyncManager();
sync.start();

app.get("/api/sync", (_req, res) => {
  res.setHeader("Cache-Control", "no-store");
  res.json(sync.getStatus());
});

app.post("/api/sync/run", (_req, res) => {
  void sync.runNow();
  res.status(202).json({ started: true });
});

// Dynamic photo route — sources can appear/disappear between requests.
app.get("/photos/:sourceId/:file", (req, res) => {
  let sources: SourceInfo[] = [];
  try {
    sources = JSON.parse(fs.readFileSync(SOURCES_JSON, "utf8")) as SourceInfo[];
  } catch {
    // no sources yet
  }
  const source = sources.find((s) => s.id === req.params.sourceId);
  if (!source) {
    res.status(404).end();
    return;
  }
  const file = path.basename(req.params.file ?? ""); // no traversal
  const abs = path.join(source.path, "photos", file);
  if (!file || !fs.existsSync(abs)) {
    res.status(404).end();
    return;
  }
  res.sendFile(abs, { maxAge: "30d", immutable: true });
});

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
