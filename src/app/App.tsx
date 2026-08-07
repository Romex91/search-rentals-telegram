import { useCallback, useEffect, useMemo, useState } from "react";
import type { AppData, Listing } from "../shared/types.js";
import { FiltersBar } from "./components/Filters.js";
import type { Coords, GeocodeProgress } from "./components/GeocoderQueue.js";
import { Lightbox, type LightboxState } from "./components/Lightbox.js";
import { ListingCard } from "./components/ListingCard.js";
import { MapView } from "./components/MapView.js";
import { SourcesPanel } from "./components/SourcesPanel.js";
import {
  applyFilters,
  contactKeyOf,
  EMPTY_FILTERS,
  type Filters,
} from "./lib/filter.js";
import { plural } from "./lib/format.js";

interface Config {
  googleMapsApiKey: string | null;
  usdRate: number;
}

export function App() {
  const [data, setData] = useState<AppData | null>(null);
  const [config, setConfig] = useState<Config | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [filters, setFilters] = useState<Filters>(EMPTY_FILTERS);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [lightbox, setLightbox] = useState<LightboxState | null>(null);
  const [sourcesOpen, setSourcesOpen] = useState(false);
  const [coords, setCoords] = useState<Record<string, Coords>>({});
  const [geoProgress, setGeoProgress] = useState<GeocodeProgress | null>(null);

  const onGeocodeResult = useCallback((id: string, c: Coords) => {
    setCoords((prev) => ({ ...prev, [id]: c }));
  }, []);
  const onGeocodeProgress = useCallback(
    (p: GeocodeProgress) => setGeoProgress(p),
    [],
  );

  const geocodeItems = useMemo(
    () =>
      (data?.listings ?? [])
        .filter((l) => l.geoAddress)
        .map((l) => ({ id: l.id, address: l.geoAddress! })),
    [data],
  );

  useEffect(() => {
    Promise.all([
      fetch("/api/config").then((r) => r.json() as Promise<Config>),
      fetch("/api/listings").then(async (r) => {
        if (!r.ok) {
          const body = (await r.json().catch(() => null)) as { error?: string } | null;
          throw new Error(body?.error ?? `HTTP ${r.status}`);
        }
        return r.json() as Promise<AppData>;
      }),
    ])
      .then(([cfg, d]) => {
        setConfig(cfg);
        setData(d);
      })
      .catch((err) => setError(err instanceof Error ? err.message : String(err)));
  }, []);

  const usdRate = config?.usdRate ?? 387;

  const filtered = useMemo(() => {
    if (!data) return [];
    const result = applyFilters(data.listings, filters, usdRate);
    // Overlay browser-resolved coordinates.
    return result.map((l) => {
      const c = coords[l.id];
      return c
        ? { ...l, lat: c.lat, lng: c.lng, geoPrecision: c.precision }
        : l;
    });
  }, [data, filters, usdRate, coords]);

  const contactCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const l of data?.listings ?? []) {
      const key = contactKeyOf(l);
      if (key) counts.set(key, (counts.get(key) ?? 0) + 1);
    }
    return counts;
  }, [data]);

  // Drop a stale selection when it gets filtered out.
  useEffect(() => {
    if (selectedId && !filtered.some((l) => l.id === selectedId)) {
      setSelectedId(null);
    }
  }, [filtered, selectedId]);

  const scrollToCard = (id: string) => {
    setSelectedId(id);
    requestAnimationFrame(() => {
      document
        .querySelector(`[data-listing-id="${CSS.escape(id)}"]`)
        ?.scrollIntoView({ block: "center", behavior: "smooth" });
    });
  };

  const locateOnMap = (id: string) => {
    setSelectedId(id);
    document
      .querySelector('[data-testid="map-pane"]')
      ?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  };

  if (error) {
    return (
      <div className="boot-error" data-testid="boot-error">
        <h1>Не удалось загрузить данные</h1>
        <p>{error}</p>
      </div>
    );
  }

  if (!data || !config) {
    return (
      <div className="boot-loading" data-testid="boot-loading">
        Загрузка…
      </div>
    );
  }

  return (
    <div className="app">
      <header className="app-header">
        <h1>Аренда квартир — Ереван</h1>
        <div className="results-count" data-testid="results-count">
          Найдено: {filtered.length}{" "}
          {plural(filtered.length, "квартира", "квартиры", "квартир")}
          {filtered.length !== data.listings.length &&
            ` из ${data.listings.length}`}
        </div>
        <button
          type="button"
          className={sourcesOpen ? "chip active sources-toggle" : "chip sources-toggle"}
          data-testid="sources-toggle"
          onClick={() => setSourcesOpen((o) => !o)}
        >
          Источники ({data.meta.sources?.length ?? 0})
        </button>
      </header>

      <SourcesPanel sources={data.meta.sources ?? []} open={sourcesOpen} />

      <FiltersBar
        listings={data.listings}
        filters={filters}
        onChange={setFilters}
        onReset={() => setFilters(EMPTY_FILTERS)}
      />

      <main className="main">
        <section className="list-pane" data-testid="list-pane">
          {filtered.length === 0 ? (
            <div className="empty-state" data-testid="empty-state">
              <p>Ничего не найдено по выбранным фильтрам.</p>
              <p className="hint">
                Подсказка: часть объявлений не упоминает удобства явно — снимите
                фильтры удобств, чтобы увидеть варианты со статусом «неизвестно».
              </p>
            </div>
          ) : (
            filtered.map((l: Listing) => {
              const contactKey = contactKeyOf(l);
              return (
                <ListingCard
                  key={l.id}
                  listing={l}
                  usdRate={usdRate}
                  selected={l.id === selectedId}
                  onLocate={locateOnMap}
                  onOpenPhotos={(photos, index) =>
                    setLightbox({ photos, index })
                  }
                  sameContactCount={
                    contactKey ? (contactCounts.get(contactKey) ?? 1) : 1
                  }
                  onFilterByContact={
                    contactKey
                      ? () =>
                          setFilters((f) => ({ ...f, contact: contactKey }))
                      : undefined
                  }
                />
              );
            })
          )}
        </section>

        <section className="map-pane" data-testid="map-pane">
          <MapView
            apiKey={config.googleMapsApiKey}
            listings={filtered}
            geocodeItems={geocodeItems}
            geocodeProgress={geoProgress}
            onGeocodeResult={onGeocodeResult}
            onGeocodeProgress={onGeocodeProgress}
            selectedId={selectedId}
            onSelect={setSelectedId}
            onShowCard={scrollToCard}
          />
        </section>
      </main>

      <Lightbox
        state={lightbox}
        onClose={() => setLightbox(null)}
        onNavigate={(index) =>
          setLightbox((s) => (s ? { ...s, index } : s))
        }
      />
    </div>
  );
}
