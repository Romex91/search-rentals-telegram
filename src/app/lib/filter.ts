import type { AmenityKey, Listing } from "../../shared/types.js";

export type SortKey =
  | "newest"
  | "price-asc"
  | "price-desc"
  | "ppm2-asc"
  | "area-desc";

export type DealFilter = "rent" | "daily" | "sale" | "all";

export interface Filters {
  query: string;
  /** "rent" also includes listings the classifier could not label. */
  deal: DealFilter;
  districts: string[];
  rooms: number[]; // 0 = студия, 4 = 4+
  /** Always in AMD — all prices are auto-converted to dram. */
  priceMin: string;
  priceMax: string;
  areaMin: string;
  areaMax: string;
  amenities: AmenityKey[];
  sort: SortKey;
  /** Contact key (phone or @handle) — set by "ещё от этого контакта". */
  contact: string | null;
}

export const EMPTY_FILTERS: Filters = {
  query: "",
  deal: "rent",
  districts: [],
  rooms: [],
  priceMin: "",
  priceMax: "",
  areaMin: "",
  areaMax: "",
  amenities: [],
  sort: "newest",
  contact: null,
};

/** Stable identity of the person behind a listing: phone first, then handle. */
export function contactKeyOf(l: Listing): string | null {
  if (l.contact.phone) return l.contact.phone;
  if (l.contact.telegram) return `@${l.contact.telegram}`;
  return null;
}

export const OTHER_DISTRICT = "Прочее";

function parseAmd(value: string): number | null {
  const n = Number(value.replace(/\s/g, ""));
  if (!Number.isFinite(n) || value.trim() === "") return null;
  return n;
}

export function districtOf(l: Listing): string {
  return l.district && l.district !== "other" ? l.district : OTHER_DISTRICT;
}

export function applyFilters(listings: Listing[], f: Filters): Listing[] {
  const q = f.query.trim().toLowerCase();
  const priceMin = parseAmd(f.priceMin);
  const priceMax = parseAmd(f.priceMax);
  const areaMin = f.areaMin.trim() === "" ? null : Number(f.areaMin);
  const areaMax = f.areaMax.trim() === "" ? null : Number(f.areaMax);

  const out = listings.filter((l) => {
    if (f.deal !== "all") {
      const d = l.dealType;
      if (f.deal === "rent" && !(d === "rent_monthly" || d === null)) return false;
      if (f.deal === "daily" && d !== "rent_daily") return false;
      if (f.deal === "sale" && d !== "sale") return false;
    }
    if (f.contact && contactKeyOf(l) !== f.contact) return false;
    if (q) {
      const hay =
        `${l.text} ${l.address ?? ""} ${l.code ?? ""} ${l.contact.telegram ?? ""}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    if (f.districts.length > 0 && !f.districts.includes(districtOf(l))) {
      return false;
    }
    if (f.rooms.length > 0) {
      if (l.rooms == null && !l.isStudio) return false;
      const r = l.isStudio ? 0 : (l.rooms ?? -1);
      const matches = f.rooms.some((want) =>
        want === 4 ? r >= 4 : r === want,
      );
      if (!matches) return false;
    }
    if (priceMin != null && (l.priceAmd == null || l.priceAmd < priceMin)) {
      return false;
    }
    if (priceMax != null && (l.priceAmd == null || l.priceAmd > priceMax)) {
      return false;
    }
    if (areaMin != null && (l.area == null || l.area < areaMin)) return false;
    if (areaMax != null && (l.area == null || l.area > areaMax)) return false;
    for (const a of f.amenities) {
      if (l.amenities[a] !== true) return false;
    }
    return true;
  });

  const nullsLast =
    (get: (l: Listing) => number | null, dir: 1 | -1) =>
    (a: Listing, b: Listing): number => {
      const va = get(a);
      const vb = get(b);
      if (va == null && vb == null) return 0;
      if (va == null) return 1;
      if (vb == null) return -1;
      return (va - vb) * dir;
    };

  switch (f.sort) {
    case "newest":
      out.sort((a, b) => b.lastSeen.localeCompare(a.lastSeen));
      break;
    case "price-asc":
      out.sort(nullsLast((l) => l.priceAmd, 1));
      break;
    case "price-desc":
      out.sort(nullsLast((l) => l.priceAmd, -1));
      break;
    case "ppm2-asc":
      out.sort(nullsLast((l) => l.pricePerM2, 1));
      break;
    case "area-desc":
      out.sort(nullsLast((l) => l.area, -1));
      break;
  }
  return out;
}
