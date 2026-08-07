/** Canonical Yerevan districts as they appear in the channel ("Район: …"). */
export const DISTRICTS = [
  "Кентрон",
  "Арабкир",
  "Ачапняк",
  "Аван",
  "Давташен",
  "Эребуни",
  "Зейтун Канакер",
  "Малатия Себастия",
  "Нор Норк",
  "Норк Мараш",
  "Шенгавит",
  "Нубарашен",
] as const;
export type District = (typeof DISTRICTS)[number];

/** One Telegram export found on disk. */
export interface SourceInfo {
  id: string;
  /** Chat/channel name. */
  name: string;
  path: string;
  format: "html" | "json";
  /** When the export was produced (file mtime, ISO). */
  exportedAt: string;
  /** Date of the newest message in the export (ISO). */
  lastMessageAt: string;
  messageCount: number;
  postCount: number;
}

/** One message parsed from a Telegram export (HTML or JSON format). */
export interface RawMessage {
  sourceId: string;
  id: number;
  /** ISO 8601 with explicit +04:00 offset. */
  date: string;
  joined: boolean;
  text: string | null;
  /** Values are server URL paths: /photos/<sourceId>/<file> */
  photos: { full: string; thumb: string }[];
  hashtags: string[];
  links: string[];
}

/** A deduplicated listing before AI extraction. */
export interface RawListing {
  id: string; // code when present, otherwise "fp-<hash8>"
  /** Source of the post whose text won the merge. */
  sourceId: string;
  code: string | null;
  text: string;
  hashtags: string[];
  photos: { full: string; thumb: string }[];
  contact: { telegram: string | null; phone: string | null };
  firstSeen: string;
  lastSeen: string;
  repostCount: number;
  messageIds: number[];
}

export type AmenityKey =
  | "dishwasher"
  | "washing_machine"
  | "air_conditioner"
  | "elevator"
  | "balcony"
  | "parking"
  | "furnished"
  | "internet"
  | "pets_allowed"
  | "kids_allowed"
  | "newbuild";

export const AMENITY_KEYS: AmenityKey[] = [
  "dishwasher",
  "washing_machine",
  "air_conditioner",
  "elevator",
  "balcony",
  "parking",
  "furnished",
  "internet",
  "pets_allowed",
  "kids_allowed",
  "newbuild",
];

export type GeoPrecision = "exact" | "street" | "district" | "none";

export type DealType = "rent_monthly" | "rent_daily" | "sale";

/** Final listing served to the app. */
export interface Listing {
  id: string;
  code: string | null;
  text: string;
  firstSeen: string;
  lastSeen: string;
  repostCount: number;
  /** Server-relative URLs: /photos/<file> */
  photos: string[];
  fullPhotos: string[];
  contact: { telegram: string | null; phone: string | null };
  rooms: number | null;
  isStudio: boolean;
  area: number | null;
  floor: number | null;
  floorsTotal: number | null;
  price: {
    amount: number | null;
    currency: "AMD" | "USD" | null;
    period: "month" | "day" | null;
    negotiable: boolean;
  };
  priceAmd: number | null;
  pricePerM2: number | null;
  dealType: DealType | null;
  district: string | null;
  address: string | null;
  /** Geocoder-friendly address; coordinates are resolved in the browser. */
  geoAddress: string | null;
  lat: number | null;
  lng: number | null;
  geoPrecision: GeoPrecision;
  amenities: Record<AmenityKey, boolean | null>;
}

export interface AppData {
  meta: {
    generatedAt: string;
    usdRate: number;
    total: number;
    sources: SourceInfo[];
  };
  listings: Listing[];
}

/** Auto-sync state served at /api/sync. */
export interface SyncStatus {
  state: "idle" | "syncing" | "error";
  stage: string | null;
  lastSyncAt: string | null;
  lastError: string | null;
}

/** Live AI-extraction progress written by 03-extract.ts, served at /api/progress. */
export interface ExtractProgress {
  running: boolean;
  total: number;
  done: number;
  failed: number;
  cacheHits: number;
  startedAt: string | null;
  updatedAt: string | null;
  /** Per-source breakdown, keyed by sourceId. */
  perSource?: Record<
    string,
    { name: string; done: number; total: number; failed: number }
  >;
}
