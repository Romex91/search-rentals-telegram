import { useState } from "react";
import type { AmenityKey, Listing } from "../../shared/types.js";
import { fmtDate, fmtNumber, plural } from "../lib/format.js";
import { PhotoGrid } from "./PhotoGrid.js";

const AMENITY_SHORT: Record<AmenityKey, string> = {
  dishwasher: "посудомойка",
  washing_machine: "стиралка",
  air_conditioner: "кондиционер",
  elevator: "лифт",
  balcony: "балкон",
  parking: "парковка",
  furnished: "мебель",
  internet: "интернет",
  pets_allowed: "питомцы ок",
  kids_allowed: "дети ок",
  newbuild: "новостройка",
};

interface Props {
  listing: Listing;
  selected: boolean;
  onLocate(id: string): void;
  onOpenPhotos(photos: string[], index: number): void;
  /** Listings sharing this card's contact (including this one). */
  sameContactCount?: number;
  onFilterByContact?(): void;
}

export function ListingCard({
  listing: l,
  selected,
  onLocate,
  onOpenPhotos,
  sameContactCount = 1,
  onFilterByContact,
}: Props) {
  const [expanded, setExpanded] = useState(false);

  const trueAmenities = (Object.keys(AMENITY_SHORT) as AmenityKey[]).filter(
    (k) => l.amenities[k] === true,
  );
  // Dishwasher first — it's the marquee filter.
  trueAmenities.sort((a, b) =>
    a === "dishwasher" ? -1 : b === "dishwasher" ? 1 : 0,
  );
  const falseAmenities = (Object.keys(AMENITY_SHORT) as AmenityKey[]).filter(
    (k) => l.amenities[k] === false,
  );

  return (
    <article
      className={selected ? "card selected" : "card"}
      data-testid="listing-card"
      data-listing-id={l.id}
    >
      <header className="card-header">
        <div className="card-price">
          <span data-testid="listing-price">
            {l.priceAmd != null
              ? `${fmtNumber(l.priceAmd)} AMD`
              : "Цена не указана"}
          </span>
          {l.price.currency === "USD" && l.price.amount != null && (
            <span className="approx"> (${fmtNumber(l.price.amount)})</span>
          )}
          {l.price.negotiable && <span className="badge">торг</span>}
        </div>
        {l.pricePerM2 != null && (
          <div className="ppm2" data-testid="listing-ppm2">
            {fmtNumber(l.pricePerM2)} AMD/м²
          </div>
        )}
      </header>

      <div className="card-badges">
        <span className="badge" data-testid="listing-rooms">
          {l.isStudio ? "студия" : l.rooms != null ? `${l.rooms}-комн.` : "?-комн."}
        </span>
        {l.area != null && (
          <span className="badge" data-testid="listing-area">
            {l.area} м²
          </span>
        )}
        {l.floor != null && (
          <span className="badge">
            {l.floor}
            {l.floorsTotal != null ? `/${l.floorsTotal}` : ""} этаж
          </span>
        )}
        {l.district && (
          <span className="badge district" data-testid="listing-district">
            {l.district === "other" ? "Прочее" : l.district}
          </span>
        )}
        {l.dealType === "sale" && (
          <span className="badge sale" data-testid="listing-deal-sale">
            продажа
          </span>
        )}
        {l.dealType === "rent_daily" && (
          <span className="badge sale">посуточно</span>
        )}
      </div>

      {l.address && <div className="card-address">📍 {l.address}</div>}

      <PhotoGrid
        thumbs={l.photos}
        onOpen={(index) => onOpenPhotos(l.fullPhotos, index)}
      />


      {(trueAmenities.length > 0 || falseAmenities.length > 0) && (
        <div className="amenity-chips">
          {trueAmenities.map((k) => (
            <span
              key={k}
              className="amenity yes"
              data-testid={`amenity-${k}`}
            >
              ✓ {AMENITY_SHORT[k]}
            </span>
          ))}
          {falseAmenities.map((k) => (
            <span key={k} className="amenity no">
              ✗ {AMENITY_SHORT[k]}
            </span>
          ))}
        </div>
      )}

      <div className="card-actions">
        <button
          type="button"
          className="link-btn"
          data-testid="listing-text-toggle"
          onClick={() => setExpanded((e) => !e)}
        >
          {expanded ? "Скрыть текст" : "Полный текст"}
        </button>
        {l.lat != null && (
          <button
            type="button"
            className="link-btn"
            data-testid="listing-locate"
            onClick={() => onLocate(l.id)}
          >
            Показать на карте
          </button>
        )}
        {l.contact.telegram && (
          <a
            className="link-btn"
            href={`https://t.me/${l.contact.telegram}`}
            target="_blank"
            rel="noreferrer"
          >
            @{l.contact.telegram}
          </a>
        )}
        {l.contact.phone && (
          <a className="link-btn" href={`tel:${l.contact.phone}`}>
            {l.contact.phone}
          </a>
        )}
        {sameContactCount > 1 && onFilterByContact && (
          <button
            type="button"
            className="link-btn"
            data-testid="listing-more-from-contact"
            title="Показать все объявления этого контакта"
            onClick={onFilterByContact}
          >
            Ещё {sameContactCount - 1} от этого контакта
          </button>
        )}
      </div>

      {expanded && (
        <pre className="full-text" data-testid="listing-full-text">
          {l.text}
        </pre>
      )}

      <footer className="card-footer">
        {l.code && <span className="code">{l.code}</span>}
        <span>
          {fmtDate(l.firstSeen)} – {fmtDate(l.lastSeen)}
          {l.repostCount > 1 &&
            ` · ${l.repostCount} ${plural(l.repostCount, "пост", "поста", "постов")}`}
        </span>
        {l.geoPrecision === "district" && (
          <span title="Точный адрес не геокодирован — маркер стоит в районе">
            ≈ на карте
          </span>
        )}
      </footer>
    </article>
  );
}
