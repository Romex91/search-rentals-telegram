import { useEffect } from "react";
import { useMapsLibrary } from "@vis.gl/react-google-maps";
import type { GeoPrecision } from "../../shared/types.js";

export interface Coords {
  lat: number;
  lng: number;
  precision: GeoPrecision;
}

export interface GeocodeProgress {
  done: number;
  total: number;
  failed: number;
  running: boolean;
}

const CACHE_PREFIX = "geocache:v1:";
const BOUNDS = { north: 40.24, south: 40.06, west: 44.36, east: 44.65 };
/** Google Maps Service Terms allow caching lat/lng for at most 30 days. */
const CACHE_TTL_MS = 30 * 24 * 3600 * 1000;

type CachedValue = Coords | { failed: true };

function cacheGet(address: string): CachedValue | null {
  try {
    const raw = localStorage.getItem(CACHE_PREFIX + address);
    if (!raw) return null;
    const entry = JSON.parse(raw) as { ts?: number; v?: CachedValue };
    if (!entry.ts || !entry.v || Date.now() - entry.ts > CACHE_TTL_MS) {
      localStorage.removeItem(CACHE_PREFIX + address);
      return null;
    }
    return entry.v;
  } catch {
    return null;
  }
}

function cacheSet(address: string, value: CachedValue): void {
  try {
    localStorage.setItem(
      CACHE_PREFIX + address,
      JSON.stringify({ ts: Date.now(), v: value }),
    );
  } catch {
    // Quota exceeded — geocoding still works, just uncached.
  }
}

function precisionFor(locationType: string): GeoPrecision {
  if (locationType === "ROOFTOP") return "exact";
  if (locationType === "RANGE_INTERPOLATED" || locationType === "GEOMETRIC_CENTER") {
    return "street";
  }
  return "district";
}

function inBounds(lat: number, lng: number): boolean {
  return (
    lat >= BOUNDS.south &&
    lat <= BOUNDS.north &&
    lng >= BOUNDS.west &&
    lng <= BOUNDS.east
  );
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

interface Props {
  /** listingId → geocodable address, for ALL listings (not just filtered). */
  items: { id: string; address: string }[];
  onResult(id: string, coords: Coords): void;
  onProgress(p: GeocodeProgress): void;
}

/**
 * Resolves addresses via google.maps.Geocoder in the browser — the one place a
 * referer-restricted key is valid. One-time cost per address: results are
 * cached in localStorage. No fallback: an address that fails to geocode simply
 * has no marker, and the failure count is shown.
 */
export function GeocoderQueue({ items, onResult, onProgress }: Props) {
  const geocoding = useMapsLibrary("geocoding");

  // Reruns whenever the listing set changes (auto-sync); previously resolved
  // addresses come straight from the localStorage cache, so reruns are cheap.
  useEffect(() => {
    if (!geocoding || items.length === 0) return;

    const byAddress = new Map<string, string[]>();
    for (const it of items) {
      const ids = byAddress.get(it.address);
      if (ids) ids.push(it.id);
      else byAddress.set(it.address, [it.id]);
    }

    const geocoder = new geocoding.Geocoder();
    let cancelled = false;

    void (async () => {
      const total = byAddress.size;
      let done = 0;
      let failed = 0;
      onProgress({ done, total, failed, running: true });

      for (const [address, ids] of byAddress) {
        if (cancelled) return;

        let value: CachedValue | null = cacheGet(address);
        if (!value) {
          let attempt = await geocodeOnce(geocoder, address);
          if (attempt === "over_limit") {
            // Back off and retry once; then give up on this address (uncached,
            // so a reload retries it).
            await sleep(2000);
            attempt = await geocodeOnce(geocoder, address);
          }
          value = attempt === "over_limit" ? null : attempt;
          if (value) cacheSet(address, value);
          await sleep(120); // stay well under client-side QPS limits
        }

        done++;
        if (value && !("failed" in value)) {
          for (const id of ids) onResult(id, value);
        } else {
          failed++;
        }
        onProgress({ done, total, failed, running: true });
      }
      onProgress({ done, total, failed, running: false });
    })();

    return () => {
      cancelled = true;
    };
  }, [geocoding, items, onResult, onProgress]);

  return null;
}

async function geocodeOnce(
  geocoder: google.maps.Geocoder,
  address: string,
): Promise<Coords | { failed: true } | "over_limit" | null> {
  try {
    const { results } = await geocoder.geocode({
      address,
      region: "AM",
      bounds: BOUNDS,
    });
    for (const r of results) {
      const lat = r.geometry.location.lat();
      const lng = r.geometry.location.lng();
      if (inBounds(lat, lng)) {
        return { lat, lng, precision: precisionFor(r.geometry.location_type) };
      }
    }
    return { failed: true };
  } catch (err) {
    const msg = String(err);
    if (msg.includes("OVER_QUERY_LIMIT")) return "over_limit";
    if (msg.includes("ZERO_RESULTS")) return { failed: true };
    // REQUEST_DENIED and friends: don't cache — surface via failed counter.
    console.error(`geocode "${address}":`, msg);
    return null;
  }
}
