import { useEffect, useMemo, useRef, useState } from "react";
import type { AmenityKey, Listing } from "../../shared/types.js";
import {
  districtOf,
  type DealFilter,
  type Filters,
  type SortKey,
} from "../lib/filter.js";

const DEAL_OPTIONS: { value: DealFilter; label: string }[] = [
  { value: "rent", label: "Аренда" },
  { value: "daily", label: "Посуточно" },
  { value: "sale", label: "Продажа" },
  { value: "all", label: "Все" },
];

const AMENITY_LABELS: Partial<Record<AmenityKey, string>> = {
  dishwasher: "Посудомойка",
  washing_machine: "Стиральная машина",
  air_conditioner: "Кондиционер",
  elevator: "Лифт",
  balcony: "Балкон",
  parking: "Парковка",
  pets_allowed: "Можно с питомцами",
  kids_allowed: "Можно с детьми",
  newbuild: "Новостройка",
};

const ROOM_OPTIONS: { value: number; label: string }[] = [
  { value: 0, label: "Студия" },
  { value: 1, label: "1" },
  { value: 2, label: "2" },
  { value: 3, label: "3" },
  { value: 4, label: "4+" },
];

const SORT_OPTIONS: { value: SortKey; label: string }[] = [
  { value: "newest", label: "Сначала новые" },
  { value: "price-asc", label: "Дешевле" },
  { value: "price-desc", label: "Дороже" },
  { value: "ppm2-asc", label: "Цена за м²" },
  { value: "area-desc", label: "Больше площадь" },
];

interface Props {
  listings: Listing[];
  filters: Filters;
  onChange(next: Filters): void;
  onReset(): void;
}

export function FiltersBar({ listings, filters, onChange, onReset }: Props) {
  const [districtsOpen, setDistrictsOpen] = useState(false);
  const districtRef = useRef<HTMLDivElement>(null);

  // Close the district popover on outside click / Esc.
  useEffect(() => {
    if (!districtsOpen) return;
    const onPointerDown = (e: PointerEvent) => {
      if (!districtRef.current?.contains(e.target as Node)) {
        setDistrictsOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setDistrictsOpen(false);
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [districtsOpen]);

  const districtCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const l of listings) {
      const d = districtOf(l);
      counts.set(d, (counts.get(d) ?? 0) + 1);
    }
    return [...counts.entries()].sort((a, b) => b[1] - a[1]);
  }, [listings]);

  const set = (patch: Partial<Filters>) => onChange({ ...filters, ...patch });

  const toggle = <T,>(arr: T[], v: T): T[] =>
    arr.includes(v) ? arr.filter((x) => x !== v) : [...arr, v];

  return (
    <div className="filters" data-testid="filters">
      <div className="filters-row">
        <div className="rooms-toggles" role="group" aria-label="Тип сделки">
          {DEAL_OPTIONS.map((d) => (
            <button
              key={d.value}
              type="button"
              data-testid={`filter-deal-${d.value}`}
              className={filters.deal === d.value ? "chip active" : "chip"}
              onClick={() => set({ deal: d.value })}
            >
              {d.label}
            </button>
          ))}
        </div>

        <input
          className="query-input"
          data-testid="filter-query"
          type="text"
          placeholder="Поиск: улица, код, текст…"
          value={filters.query}
          onChange={(e) => set({ query: e.target.value })}
        />

        <div className="district-select" ref={districtRef}>
          <button
            type="button"
            data-testid="filter-district"
            className={filters.districts.length ? "chip active" : "chip"}
            onClick={() => setDistrictsOpen((o) => !o)}
          >
            {filters.districts.length
              ? `Район: ${filters.districts.join(", ")}`
              : "Район: все"}
            <span className="caret">▾</span>
          </button>
          {districtsOpen && (
            <div className="district-popover" data-testid="district-popover">
              {districtCounts.map(([d, count]) => (
                <label key={d} className="district-option">
                  <input
                    type="checkbox"
                    data-testid={`district-option-${d}`}
                    checked={filters.districts.includes(d)}
                    onChange={() =>
                      set({ districts: toggle(filters.districts, d) })
                    }
                  />
                  <span>{d}</span>
                  <span className="count">{count}</span>
                </label>
              ))}
            </div>
          )}
        </div>

        <div className="rooms-toggles" role="group" aria-label="Комнаты">
          {ROOM_OPTIONS.map((r) => (
            <button
              key={r.value}
              type="button"
              data-testid={`filter-rooms-${r.value}`}
              className={
                filters.rooms.includes(r.value) ? "chip active" : "chip"
              }
              onClick={() => set({ rooms: toggle(filters.rooms, r.value) })}
            >
              {r.label}
            </button>
          ))}
        </div>

        <select
          data-testid="sort-select"
          value={filters.sort}
          onChange={(e) => set({ sort: e.target.value as SortKey })}
        >
          {SORT_OPTIONS.map((s) => (
            <option key={s.value} value={s.value}>
              {s.label}
            </option>
          ))}
        </select>

        {filters.contact && (
          <button
            type="button"
            className="chip active contact-chip"
            data-testid="filter-contact-clear"
            title="Снять фильтр по контакту"
            onClick={() => set({ contact: null })}
          >
            Контакт: {filters.contact} ✕
          </button>
        )}
      </div>

      <div className="filters-row">
        <span className="filter-label">Цена, AMD</span>
        <input
          className="num-input"
          data-testid="filter-price-min"
          type="text"
          inputMode="numeric"
          placeholder="от"
          value={filters.priceMin}
          onChange={(e) => set({ priceMin: e.target.value })}
        />
        <span>–</span>
        <input
          className="num-input"
          data-testid="filter-price-max"
          type="text"
          inputMode="numeric"
          placeholder="до"
          value={filters.priceMax}
          onChange={(e) => set({ priceMax: e.target.value })}
        />

        <span className="filter-label">Площадь, м²</span>
        <input
          className="num-input small"
          data-testid="filter-area-min"
          type="text"
          inputMode="numeric"
          placeholder="от"
          value={filters.areaMin}
          onChange={(e) => set({ areaMin: e.target.value })}
        />
        <span>–</span>
        <input
          className="num-input small"
          data-testid="filter-area-max"
          type="text"
          inputMode="numeric"
          placeholder="до"
          value={filters.areaMax}
          onChange={(e) => set({ areaMax: e.target.value })}
        />

        <button
          type="button"
          className="reset-btn"
          data-testid="filter-reset"
          onClick={onReset}
        >
          Сбросить
        </button>
      </div>

      <div className="filters-row amenities-row">
        {(Object.keys(AMENITY_LABELS) as AmenityKey[]).map((k) => (
          <label key={k} className="amenity-checkbox">
            <input
              type="checkbox"
              data-testid={`filter-amenity-${k}`}
              checked={filters.amenities.includes(k)}
              onChange={() => set({ amenities: toggle(filters.amenities, k) })}
            />
            <span>{AMENITY_LABELS[k]}</span>
          </label>
        ))}
      </div>
    </div>
  );
}
