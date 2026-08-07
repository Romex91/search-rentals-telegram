import fs from "node:fs";
import type {
  AmenityKey,
  AppData,
  Listing,
  RawListing,
  SourceInfo,
} from "../shared/types.js";
import { AMENITY_KEYS } from "../shared/types.js";
import type { ExtractedListing } from "./03-extract.js";
import { usdRate } from "./lib/env.js";
import {
  LISTINGS_EXTRACTED_JSON,
  LISTINGS_FINAL_JSON,
  LISTINGS_RAW_JSON,
  SOURCES_JSON,
} from "./lib/paths.js";

// Post-parse sanity clamps for AI price output, bounded per deal type.
function clampPrice(
  amount: number | null,
  currency: "AMD" | "USD" | null,
  deal: "rent_monthly" | "rent_daily" | "sale" | null,
): { amount: number | null; currency: "AMD" | "USD" | null } {
  if (amount == null) return { amount: null, currency };
  const bounds =
    deal === "sale"
      ? { usdToAmdAt: 5_000_000, amd: [1_000_000, 2_000_000_000], usd: [5_000, 5_000_000] }
      : deal === "rent_daily"
        ? { usdToAmdAt: 50_000, amd: [3_000, 1_000_000], usd: [10, 3_000] }
        : { usdToAmdAt: 50_000, amd: [50_000, 10_000_000], usd: [150, 20_000] };
  // AMD-magnitude number mislabeled as USD.
  if (currency === "USD" && amount >= bounds.usdToAmdAt) currency = "AMD";
  const [lo, hi] = currency === "USD" ? bounds.usd : bounds.amd;
  if (amount < lo! || amount > hi!) return { amount: null, currency: null };
  return { amount, currency };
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
  const rate = usdRate();
  const warnings: string[] = [];

  const listings: Listing[] = raw.map((l) => {
    const ex = extracted.get(l.id);

    const clamped = clampPrice(
      ex?.price?.amount ?? null,
      ex?.price?.currency ?? null,
      ex?.dealType?.deal ?? null,
    );
    const amount = clamped.amount;
    const currency = clamped.currency;
    if (amount === null && ex?.price?.amount != null) {
      warnings.push(
        `${l.id}: price ${ex.price.amount} ${ex?.price?.currency ?? "?"} outside sane range — dropped`,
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
      // Already server URL paths (/photos/<sourceId>/<file>) since stage 1.
      photos: l.photos.map((p) => p.thumb),
      fullPhotos: l.photos.map((p) => p.full),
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
      dealType: ex?.dealType?.deal ?? null,
      district: ex?.address?.district ?? null,
      address:
        ex?.address?.raw_address ?? ex?.address?.normalized_address ?? null,
      // Geocoding happens in the browser (referer-restricted keys only work
      // there); geoAddress is the geocoder-friendly form.
      geoAddress: ex?.address?.normalized_address ?? null,
      lat: null,
      lng: null,
      geoPrecision: "none",
      amenities,
    };
  });

  const sources = JSON.parse(
    fs.readFileSync(SOURCES_JSON, "utf8"),
  ) as SourceInfo[];

  const data: AppData = {
    meta: {
      generatedAt: new Date().toISOString(),
      usdRate: rate,
      total: listings.length,
      sources,
    },
    listings,
  };

  fs.writeFileSync(LISTINGS_FINAL_JSON, JSON.stringify(data));

  const pct = (n: number) =>
    listings.length === 0 ? "n/a" : `${((n / listings.length) * 100).toFixed(0)}%`;
  const c = (fn: (l: Listing) => boolean) => listings.filter(fn).length;

  console.log(`assembled ${listings.length} listings (USD rate ${rate})`);
  console.log(`coverage:`);
  console.log(`  price:      ${pct(c((l) => l.priceAmd != null))}`);
  console.log(`  rooms:      ${pct(c((l) => l.rooms != null))}`);
  console.log(`  area:       ${pct(c((l) => l.area != null))}`);
  console.log(`  district:   ${pct(c((l) => l.district != null))}`);
  console.log(
    `  geo address (browser geocoding input): ${pct(c((l) => l.geoAddress != null))}`,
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
