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

/** One message div parsed from the Telegram HTML export. */
export interface RawMessage {
  id: number;
  /** ISO 8601 with explicit +04:00 offset. */
  date: string;
  joined: boolean;
  text: string | null;
  photos: { full: string; thumb: string }[];
  hashtags: string[];
  links: string[];
}

/** A deduplicated listing before AI extraction. */
export interface RawListing {
  id: string; // code when present, otherwise "fp-<hash8>"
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
  district: string | null;
  address: string | null;
  lat: number | null;
  lng: number | null;
  geoPrecision: GeoPrecision;
  amenities: Record<AmenityKey, boolean | null>;
}

export interface AppData {
  meta: { generatedAt: string; usdRate: number; total: number };
  listings: Listing[];
}
