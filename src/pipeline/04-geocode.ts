import fs from "node:fs";
import path from "node:path";
import type { GeoPrecision, RawListing } from "../shared/types.js";
import type { ExtractedListing } from "./03-extract.js";
import { DiskCache, sha256 } from "./lib/cache.js";
import { env } from "./lib/env.js";
import { mapWithConcurrency } from "./lib/pool.js";
import {
  CACHE_DIR,
  LISTINGS_EXTRACTED_JSON,
  LISTINGS_GEO_JSON,
  LISTINGS_RAW_JSON,
} from "./lib/paths.js";

export interface GeoResult {
  id: string;
  lat: number | null;
  lng: number | null;
  geoPrecision: GeoPrecision;
  formattedAddress: string | null;
}

// Yerevan bounding box (approx): lat 40.06–40.24, lng 44.36–44.65
const BBOX = { latMin: 40.06, latMax: 40.24, lngMin: 44.36, lngMax: 44.65 };

/**
 * Last-resort approximate district centers, used ONLY when the Geocoding API is
 * unavailable (no key / network failure). Marked geoPrecision:"district" and
 * jittered so they are never presented as exact locations.
 */
const FALLBACK_CENTROIDS: Record<string, { lat: number; lng: number }> = {
  Кентрон: { lat: 40.181, lng: 44.514 },
  Арабкир: { lat: 40.205, lng: 44.49 },
  Ачапняк: { lat: 40.2, lng: 44.455 },
  Аван: { lat: 40.217, lng: 44.568 },
  Давташен: { lat: 40.228, lng: 44.489 },
  Эребуни: { lat: 40.145, lng: 44.532 },
  "Зейтун Канакер": { lat: 40.21, lng: 44.53 },
  "Малатия Себастия": { lat: 40.166, lng: 44.446 },
  "Нор Норк": { lat: 40.19, lng: 44.59 },
  "Норк Мараш": { lat: 40.17, lng: 44.545 },
  Шенгавит: { lat: 40.15, lng: 44.48 },
  Нубарашен: { lat: 40.1, lng: 44.55 },
};

interface GeocodeResponse {
  status: string;
  results: {
    geometry: {
      location: { lat: number; lng: number };
      location_type: string;
    };
    formatted_address: string;
  }[];
}

const cache = new DiskCache(path.join(CACHE_DIR, "geocode"));

async function geocode(
  address: string,
  key: string,
): Promise<GeocodeResponse> {
  const cacheKey = sha256(address);
  const cached = cache.get<GeocodeResponse>(cacheKey);
  if (cached) return cached;

  const url = new URL("https://maps.googleapis.com/maps/api/geocode/json");
  url.searchParams.set("address", address);
  url.searchParams.set("region", "am");
  url.searchParams.set("language", "ru");
  url.searchParams.set("components", "country:AM");
  url.searchParams.set(
    "bounds",
    `${BBOX.latMin},${BBOX.lngMin}|${BBOX.latMax},${BBOX.lngMax}`,
  );
  url.searchParams.set("key", key);
  url.searchParams.set("solution_id", "gmp_git_agentskills_v1");

  const res = await fetch(url);
  if (!res.ok) throw new Error(`geocode HTTP ${res.status}`);
  const body = (await res.json()) as GeocodeResponse;
  if (body.status !== "OK" && body.status !== "ZERO_RESULTS") {
    // Do not cache quota/key errors.
    throw new Error(`geocode status ${body.status}`);
  }
  cache.set(cacheKey, body);
  return body;
}

function inBbox(lat: number, lng: number): boolean {
  return (
    lat >= BBOX.latMin &&
    lat <= BBOX.latMax &&
    lng >= BBOX.lngMin &&
    lng <= BBOX.lngMax
  );
}

function precisionFor(locationType: string): GeoPrecision {
  if (locationType === "ROOFTOP") return "exact";
  if (locationType === "RANGE_INTERPOLATED" || locationType === "GEOMETRIC_CENTER") {
    return "street";
  }
  return "district";
}

/** Deterministic jitter (±0.004°) so fallback markers don't stack. */
function jitter(id: string, coord: { lat: number; lng: number }) {
  const h = sha256(id);
  const dx = (parseInt(h.slice(0, 8), 16) / 0xffffffff - 0.5) * 0.008;
  const dy = (parseInt(h.slice(8, 16), 16) / 0xffffffff - 0.5) * 0.008;
  return { lat: coord.lat + dx, lng: coord.lng + dy };
}

function pickResult(body: GeocodeResponse) {
  for (const r of body.results) {
    const { lat, lng } = r.geometry.location;
    if (inBbox(lat, lng)) return r;
  }
  return null;
}

async function main(): Promise<void> {
  const raw = JSON.parse(
    fs.readFileSync(LISTINGS_RAW_JSON, "utf8"),
  ) as RawListing[];
  const extracted = new Map(
    (
      JSON.parse(
        fs.readFileSync(LISTINGS_EXTRACTED_JSON, "utf8"),
      ) as ExtractedListing[]
    ).map((e) => [e.id, e]),
  );

  // Referer-restricted browser keys are rejected by the Geocoding web service —
  // allow a separate server-side key.
  const key = env("GOOGLE_GEOCODING_API_KEY") ?? env("GOOGLE_MAPS_API_KEY");
  if (!key) {
    console.warn(
      "GOOGLE_MAPS_API_KEY not set — all listings fall back to approximate district centers.",
    );
  }

  const stats = { exact: 0, street: 0, district: 0, none: 0, apiErrors: 0 };

  const results = await mapWithConcurrency(raw, 5, async (l): Promise<GeoResult> => {
    const ex = extracted.get(l.id);
    const address =
      ex?.address?.normalized_address ?? ex?.address?.raw_address ?? null;
    const district = ex?.address?.district ?? null;
    const canonicalDistrict =
      district && district in FALLBACK_CENTROIDS ? district : null;

    // 1. Full address through the Geocoding API.
    if (key && address) {
      try {
        const body = await geocode(address, key);
        const r = pickResult(body);
        if (r) {
          const precision = precisionFor(r.geometry.location_type);
          stats[precision]++;
          return {
            id: l.id,
            lat: r.geometry.location.lat,
            lng: r.geometry.location.lng,
            geoPrecision: precision,
            formattedAddress: r.formatted_address,
          };
        }
      } catch (err) {
        stats.apiErrors++;
        console.warn(`geocode failed for ${l.id} "${address}": ${err}`);
      }
    }

    // 2. District name through the Geocoding API (real coordinates, cached once
    //    per district), jittered per listing.
    if (key && canonicalDistrict) {
      try {
        const body = await geocode(`${canonicalDistrict}, Ереван, Армения`, key);
        const r = pickResult(body);
        if (r) {
          const j = jitter(l.id, r.geometry.location);
          stats.district++;
          return {
            id: l.id,
            lat: j.lat,
            lng: j.lng,
            geoPrecision: "district",
            formattedAddress: null,
          };
        }
      } catch (err) {
        stats.apiErrors++;
      }
    }

    // 3. Offline fallback: approximate district center + jitter.
    if (canonicalDistrict) {
      const j = jitter(l.id, FALLBACK_CENTROIDS[canonicalDistrict]!);
      stats.district++;
      return {
        id: l.id,
        lat: j.lat,
        lng: j.lng,
        geoPrecision: "district",
        formattedAddress: null,
      };
    }

    stats.none++;
    return {
      id: l.id,
      lat: null,
      lng: null,
      geoPrecision: "none",
      formattedAddress: null,
    };
  });

  for (const r of results) {
    if (r.lat !== null && r.lng !== null && !inBbox(r.lat, r.lng)) {
      // Jitter can push slightly past the bbox edge — clamp instead of failing.
      r.lat = Math.min(Math.max(r.lat, BBOX.latMin), BBOX.latMax);
      r.lng = Math.min(Math.max(r.lng, BBOX.lngMin), BBOX.lngMax);
    }
  }

  console.log(
    `geocoded ${results.length}: exact ${stats.exact}, street ${stats.street}, district ${stats.district}, none ${stats.none}, api errors ${stats.apiErrors}`,
  );

  fs.writeFileSync(LISTINGS_GEO_JSON, JSON.stringify(results, null, 1));
  console.log(`wrote ${LISTINGS_GEO_JSON}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
