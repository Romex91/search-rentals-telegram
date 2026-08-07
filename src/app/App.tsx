import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type {
  AppData,
  ExtractProgress,
  Listing,
  SyncStatus,
} from "../shared/types.js";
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
  const [syncStatus, setSyncStatus] = useState<SyncStatus | null>(null);
  const [extractProgress, setExtractProgress] =
    useState<ExtractProgress | null>(null);
  const lastLoadedRef = useRef<string | null>(null);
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

  // Config: fetch once (retry until the server is reachable).
  useEffect(() => {
    let stop = false;
    void (async () => {
      while (!stop) {
        try {
          const r = await fetch("/api/config");
          setConfig((await r.json()) as Config);
          return;
        } catch {
          await new Promise((res) => setTimeout(res, 3000));
        }
      }
    })();
    return () => {
      stop = true;
    };
  }, []);

  // Auto-sync status poll (+ live extraction progress while syncing).
  useEffect(() => {
    let stop = false;
    void (async () => {
      while (!stop) {
        try {
          const r = await fetch("/api/sync");
          const s = (await r.json()) as SyncStatus;
          setSyncStatus(s);
          if (s.state === "syncing") {
            const pr = await fetch("/api/progress");
            setExtractProgress((await pr.json()) as ExtractProgress);
          }
        } catch {
          // server briefly unreachable — keep polling
        }
        await new Promise((res) => setTimeout(res, 2000));
      }
    })();
    return () => {
      stop = true;
    };
  }, []);

  // (Re)load listings on boot and after every completed sync.
  useEffect(() => {
    const marker = syncStatus?.lastSyncAt ?? "boot";
    if (data && lastLoadedRef.current === marker) return;
    let cancelled = false;
    void (async () => {
      try {
        const r = await fetch("/api/listings");
        if (!r.ok) return; // first sync still running — next poll retries
        const d = (await r.json()) as AppData;
        if (!cancelled) {
          setData(d);
          lastLoadedRef.current = marker;
        }
      } catch {
        // retry on next sync poll
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [syncStatus, data]);

  const filtered = useMemo(() => {
    if (!data) return [];
    const result = applyFilters(data.listings, filters);
    // Overlay browser-resolved coordinates.
    return result.map((l) => {
      const c = coords[l.id];
      return c
        ? { ...l, lat: c.lat, lng: c.lng, geoPrecision: c.precision }
        : l;
    });
  }, [data, filters, coords]);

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

  const STAGE_LABELS: Record<string, string> = {
    parse: "чтение экспортов",
    dedupe: "дедупликация",
    extract: "AI-разбор",
    assemble: "сборка данных",
  };
  const extractPct =
    extractProgress && extractProgress.total > 0
      ? Math.round((extractProgress.done / extractProgress.total) * 100)
      : 0;

  if (!data || !config) {
    return (
      <div className="boot-loading" data-testid="boot-loading">
        {syncStatus?.state === "error" ? (
          <>
            <h1>Синхронизация не удалась</h1>
            <p data-testid="sync-error-detail">{syncStatus.lastError}</p>
          </>
        ) : syncStatus?.state === "syncing" ? (
          <>
            <h1>Синхронизация источников</h1>
            <p>
              этап: {STAGE_LABELS[syncStatus.stage ?? ""] ?? syncStatus.stage}
            </p>
            {syncStatus.stage === "extract" &&
              extractProgress &&
              extractProgress.total > 0 && (
                <div
                  className="ai-progress boot-progress"
                  data-testid="boot-extract-progress"
                >
                  <div className="ai-progress-label">
                    AI-разбор: {extractProgress.done} из{" "}
                    {extractProgress.total} ({extractPct}%)
                    {extractProgress.failed > 0 &&
                      ` · ошибок: ${extractProgress.failed}`}
                  </div>
                  <div className="ai-progress-track">
                    <div
                      className="ai-progress-fill running"
                      style={{ width: `${extractPct}%` }}
                    />
                  </div>
                </div>
              )}
          </>
        ) : (
          <>Загрузка…</>
        )}
      </div>
    );
  }

  if (data.meta.sources.length === 0) {
    return (
      <div className="boot-loading" data-testid="no-sources">
        <h1>Источники не найдены</h1>
        <p>
          Положите экспорт Telegram (папку <code>ChatExport…</code>, HTML или
          JSON) в <code>~/Downloads/Telegram Desktop</code> — приложение
          подхватит его автоматически.
        </p>
        {syncStatus?.state === "syncing" && <p>⟳ синхронизация…</p>}
      </div>
    );
  }

  return (
    <div className="app">
      <header className="app-header">
        <h1>Аренда квартир — Ереван</h1>
        {syncStatus?.state === "syncing" && (
          <span className="sync-chip" data-testid="sync-indicator">
            ⟳{" "}
            {syncStatus.stage === "extract" && extractProgress?.total
              ? `AI-разбор ${extractPct}%`
              : `синхронизация (${STAGE_LABELS[syncStatus.stage ?? ""] ?? syncStatus.stage})`}
            …
          </span>
        )}
        {syncStatus?.state === "error" && (
          <span
            className="sync-chip error"
            data-testid="sync-error"
            title={syncStatus.lastError ?? ""}
          >
            ⚠ ошибка синхронизации
          </span>
        )}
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
