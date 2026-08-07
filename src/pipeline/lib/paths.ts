import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));

export const ROOT = path.resolve(here, "../../..");
export const EXPORT_DIR = path.join(
  ROOT,
  "data/ChatExport_2026-08-07_Relocation_Erevan_Armenia",
);
export const BUILD_DIR = path.join(ROOT, "build");
export const CACHE_DIR = path.join(ROOT, "cache");

export const MESSAGES_JSON = path.join(BUILD_DIR, "messages.json");
export const SOURCES_JSON = path.join(BUILD_DIR, "sources.json");
export const EXTRACT_PROGRESS_JSON = path.join(
  BUILD_DIR,
  "extract-progress.json",
);
export const LISTINGS_RAW_JSON = path.join(BUILD_DIR, "listings.raw.json");
export const LISTINGS_EXTRACTED_JSON = path.join(
  BUILD_DIR,
  "listings.extracted.json",
);
export const LISTINGS_GEO_JSON = path.join(BUILD_DIR, "listings.geo.json");
export const LISTINGS_FINAL_JSON = path.join(BUILD_DIR, "listings.final.json");
export const EXTRACT_FAILURES_JSON = path.join(
  BUILD_DIR,
  "extract-failures.json",
);
