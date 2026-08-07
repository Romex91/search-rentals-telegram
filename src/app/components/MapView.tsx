import { useEffect } from "react";
import {
  AdvancedMarker,
  APIProvider,
  InfoWindow,
  Map,
  Pin,
  useAdvancedMarkerRef,
  useMap,
} from "@vis.gl/react-google-maps";
import type { Listing } from "../../shared/types.js";
import { fmtNumber } from "../lib/format.js";
import {
  GeocoderQueue,
  type Coords,
  type GeocodeProgress,
} from "./GeocoderQueue.js";

const YEREVAN = { lat: 40.1792, lng: 44.4991 };

function priceColor(l: Listing): { bg: string; border: string } {
  const p = l.priceAmd;
  if (p == null) return { bg: "#9e9e9e", border: "#616161" };
  if (p < 300_000) return { bg: "#2e9e44", border: "#1d6b2d" };
  if (p < 600_000) return { bg: "#1a73e8", border: "#0b4aa2" };
  if (p < 1_000_000) return { bg: "#f29900", border: "#a86a00" };
  return { bg: "#d93025", border: "#93201a" };
}

interface MarkerProps {
  listing: Listing;
  selected: boolean;
  onSelect(id: string | null): void;
  onShowCard(id: string): void;
}

function ListingMarker({ listing: l, selected, onSelect, onShowCard }: MarkerProps) {
  const [markerRef, marker] = useAdvancedMarkerRef();
  const color = priceColor(l);
  const approximate = l.geoPrecision === "district";

  return (
    <>
      <AdvancedMarker
        ref={markerRef}
        position={{ lat: l.lat!, lng: l.lng! }}
        title={l.address ?? l.district ?? l.id}
        zIndex={selected ? 1000 : undefined}
        onClick={() => onSelect(selected ? null : l.id)}
      >
        <Pin
          background={color.bg}
          borderColor={color.border}
          glyphColor="#ffffff"
          scale={selected ? 1.3 : approximate ? 0.75 : 0.95}
        />
      </AdvancedMarker>
      {selected && marker && (
        <InfoWindow
          anchor={marker}
          maxWidth={260}
          onCloseClick={() => onSelect(null)}
          headerContent={
            <strong>
              {l.priceAmd != null
                ? `${fmtNumber(l.priceAmd)} AMD`
                : "Цена не указана"}
            </strong>
          }
        >
          <div className="iw" data-testid="map-infowindow">
            <div>
              {l.isStudio ? "Студия" : l.rooms != null ? `${l.rooms}-комн.` : ""}
              {l.area != null ? ` · ${l.area} м²` : ""}
              {l.pricePerM2 != null ? ` · ${fmtNumber(l.pricePerM2)} AMD/м²` : ""}
            </div>
            {l.district && <div>{l.district === "other" ? "Прочее" : l.district}</div>}
            {l.address && <div className="iw-addr">{l.address}</div>}
            {approximate && <div className="iw-note">≈ примерное расположение</div>}
            <button
              type="button"
              className="iw-btn"
              data-testid="infowindow-open-card"
              onClick={() => onShowCard(l.id)}
            >
              К объявлению ↧
            </button>
          </div>
        </InfoWindow>
      )}
    </>
  );
}

/** Fits the viewport to the filtered set; pans to the selection. */
function MapController({
  listings,
  selectedId,
}: {
  listings: Listing[];
  selectedId: string | null;
}) {
  const map = useMap();

  const filterSignature = listings.map((l) => l.id).join(",");
  useEffect(() => {
    if (!map || listings.length === 0) return;
    if (selectedId) return; // don't yank the viewport while a popup is open
    const bounds = new google.maps.LatLngBounds();
    for (const l of listings) bounds.extend({ lat: l.lat!, lng: l.lng! });
    map.fitBounds(bounds, 48);
    const zoom = map.getZoom();
    if (zoom != null && zoom > 16) map.setZoom(16);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, filterSignature]);

  useEffect(() => {
    if (!map || !selectedId) return;
    const l = listings.find((x) => x.id === selectedId);
    if (!l || l.lat == null) return;
    map.panTo({ lat: l.lat, lng: l.lng! });
    const zoom = map.getZoom();
    if (zoom != null && zoom < 15) map.setZoom(15);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, selectedId]);

  return null;
}

interface MapViewProps {
  apiKey: string | null;
  listings: Listing[]; // already filtered + coord-enriched
  /** All listings — the geocode queue works ahead of the current filter. */
  geocodeItems: { id: string; address: string }[];
  geocodeProgress: GeocodeProgress | null;
  onGeocodeResult(id: string, coords: Coords): void;
  onGeocodeProgress(p: GeocodeProgress): void;
  selectedId: string | null;
  onSelect(id: string | null): void;
  onShowCard(id: string): void;
}

export function MapView({
  apiKey,
  listings,
  geocodeItems,
  geocodeProgress,
  onGeocodeResult,
  onGeocodeProgress,
  selectedId,
  onSelect,
  onShowCard,
}: MapViewProps) {
  const withCoords = listings.filter((l) => l.lat != null && l.lng != null);

  if (!apiKey) {
    return (
      <div className="map-placeholder" data-testid="map-placeholder">
        <p>
          Карта отключена: не задан <code>GOOGLE_MAPS_API_KEY</code> в{" "}
          <code>.env</code>. Без ключа координаты не определяются — маркеров
          нет.
        </p>
      </div>
    );
  }

  return (
    <APIProvider apiKey={apiKey} language="ru" region="AM">
      <Map
        mapId="DEMO_MAP_ID"
        defaultCenter={YEREVAN}
        defaultZoom={12}
        gestureHandling="greedy"
        disableDefaultUI={false}
        streetViewControl={false}
        mapTypeControl={false}
        fullscreenControl={false}
        internalUsageAttributionIds={["gmp_git_agentskills_v1"]}
      >
        {withCoords.map((l) => (
          <ListingMarker
            key={l.id}
            listing={l}
            selected={l.id === selectedId}
            onSelect={onSelect}
            onShowCard={onShowCard}
          />
        ))}
        <MapController listings={withCoords} selectedId={selectedId} />
      </Map>
      <GeocoderQueue
        items={geocodeItems}
        onResult={onGeocodeResult}
        onProgress={onGeocodeProgress}
      />
      {geocodeProgress && (
        <div
          className={`geocode-badge${geocodeProgress.running ? "" : " done"}`}
          data-testid="geocode-progress"
        >
          {geocodeProgress.running
            ? `Геокодирование: ${geocodeProgress.done}/${geocodeProgress.total}…`
            : `Адреса: ${geocodeProgress.total - geocodeProgress.failed}/${geocodeProgress.total} на карте`}
          {geocodeProgress.failed > 0 &&
            ` · не найдено: ${geocodeProgress.failed}`}
        </div>
      )}
    </APIProvider>
  );
}
