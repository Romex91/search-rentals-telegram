import { useEffect, useMemo, useState } from "react";
import type { AppData, Listing } from "../shared/types.js";
import { FiltersBar } from "./components/Filters.js";
import { ListingCard } from "./components/ListingCard.js";
import { MapView } from "./components/MapView.js";
import { applyFilters, EMPTY_FILTERS, type Filters } from "./lib/filter.js";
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

  const filtered = useMemo(
    () => (data ? applyFilters(data.listings, filters, usdRate) : []),
    [data, filters, usdRate],
  );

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
      </header>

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
            filtered.map((l: Listing) => (
              <ListingCard
                key={l.id}
                listing={l}
                usdRate={usdRate}
                selected={l.id === selectedId}
                onLocate={locateOnMap}
              />
            ))
          )}
        </section>

        <section className="map-pane" data-testid="map-pane">
          <MapView
            apiKey={config.googleMapsApiKey}
            listings={filtered}
            selectedId={selectedId}
            onSelect={setSelectedId}
            onShowCard={scrollToCard}
          />
        </section>
      </main>
    </div>
  );
}
