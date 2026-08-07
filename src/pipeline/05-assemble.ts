import fs from "node:fs";
import path from "node:path";
import type {
  AmenityKey,
  AppData,
  Listing,
  RawListing,
} from "../shared/types.js";
import { AMENITY_KEYS } from "../shared/types.js";
import type { ExtractedListing } from "./03-extract.js";
import type { GeoResult } from "./04-geocode.js";
import { usdRate } from "./lib/env.js";
import {
  LISTINGS_EXTRACTED_JSON,
  LISTINGS_FINAL_JSON,
  LISTINGS_GEO_JSON,
  LISTINGS_RAW_JSON,
} from "./lib/paths.js";

function photoUrl(exportRelative: string): string {
  // "photos/photo_134681@01-07-2026_09-58-02.jpg" → "/photos/photo_...jpg"
  return `/photos/${encodeURIComponent(path.basename(exportRelative))}`;
}

// Post-parse sanity clamps for AI price output.
function clampPrice(
  amount: number | null,
  currency: "AMD" | "USD" | null,
): number | null {
  if (amount == null) return null;
  if (currency === "AMD" && (amount < 50_000 || amount > 10_000_000)) return null;
  if (currency === "USD" && (amount < 150 || amount > 20_000)) return null;
  return amount;
}

function main(): void {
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
  const geo = new Map(
    (JSON.parse(fs.readFileSync(LISTINGS_GEO_JSON, "utf8")) as GeoResult[]).map(
      (g) => [g.id, g],
    ),
  );

  const rate = usdRate();
  const warnings: string[] = [];

  const listings: Listing[] = raw.map((l) => {
    const ex = extracted.get(l.id);
    const g = geo.get(l.id);

    const currency = ex?.price?.currency ?? null;
    const amount = clampPrice(ex?.price?.amount ?? null, currency);
    if (amount === null && ex?.price?.amount != null) {
      warnings.push(
        `${l.id}: price ${ex.price.amount} ${currency ?? "?"} outside sane range — dropped`,
      );
    }
    const priceAmd =
      amount == null || currency == null
        ? null
        : currency === "AMD"
          ? amount
          : Math.round(amount * rate);

    const area = ex?.raf?.area_m2 ?? null;
    const pricePerM2 =
      priceAmd != null && area != null && area > 0
        ? Math.round(priceAmd / area)
        : null;

    const amenities = Object.fromEntries(
      AMENITY_KEYS.map((k) => [k, ex?.amenities?.[k] ?? null]),
    ) as Record<AmenityKey, boolean | null>;

    return {
      id: l.id,
      code: l.code,
      text: l.text,
      firstSeen: l.firstSeen,
      lastSeen: l.lastSeen,
      repostCount: l.repostCount,
      photos: l.photos.map((p) => photoUrl(p.thumb)),
      fullPhotos: l.photos.map((p) => photoUrl(p.full)),
      contact: l.contact,
      rooms: ex?.raf?.rooms ?? null,
      isStudio: ex?.raf?.is_studio ?? false,
      area,
      floor: ex?.raf?.floor ?? null,
      floorsTotal: ex?.raf?.floors_total ?? null,
      price: {
        amount,
        currency: amount == null ? null : currency,
        period: ex?.price?.period ?? null,
        negotiable: ex?.price?.negotiable ?? false,
      },
      priceAmd,
      pricePerM2,
      district: ex?.address?.district ?? null,
      address:
        ex?.address?.raw_address ?? ex?.address?.normalized_address ?? null,
      lat: g?.lat ?? null,
      lng: g?.lng ?? null,
      geoPrecision: g?.geoPrecision ?? "none",
      amenities,
    };
  });

  const data: AppData = {
    meta: {
      generatedAt: new Date().toISOString(),
      usdRate: rate,
      total: listings.length,
    },
    listings,
  };

  fs.writeFileSync(LISTINGS_FINAL_JSON, JSON.stringify(data));

  const pct = (n: number) => `${((n / listings.length) * 100).toFixed(0)}%`;
  const c = (fn: (l: Listing) => boolean) => listings.filter(fn).length;

  console.log(`assembled ${listings.length} listings (USD rate ${rate})`);
  console.log(`coverage:`);
  console.log(`  price:      ${pct(c((l) => l.priceAmd != null))}`);
  console.log(`  rooms:      ${pct(c((l) => l.rooms != null))}`);
  console.log(`  area:       ${pct(c((l) => l.area != null))}`);
  console.log(`  district:   ${pct(c((l) => l.district != null))}`);
  console.log(`  coords:     ${pct(c((l) => l.lat != null))}`);
  console.log(
    `  geo exact/street: ${pct(c((l) => l.geoPrecision === "exact" || l.geoPrecision === "street"))}`,
  );
  console.log(
    `  dishwasher true:  ${c((l) => l.amenities.dishwasher === true)} listings`,
  );
  console.log(
    `  Кентрон >70m² + посудомойка: ${c(
      (l) =>
        l.district === "Кентрон" &&
        (l.area ?? 0) > 70 &&
        l.amenities.dishwasher === true,
    )} listings  ← acceptance-scenario pool`,
  );
  if (warnings.length) {
    console.log(`\nwarnings (${warnings.length}):`);
    for (const w of warnings.slice(0, 10)) console.log(`  ${w}`);
  }
  const size = fs.statSync(LISTINGS_FINAL_JSON).size;
  console.log(`\nwrote ${LISTINGS_FINAL_JSON} (${(size / 1024 / 1024).toFixed(1)} MB)`);
}

main();
