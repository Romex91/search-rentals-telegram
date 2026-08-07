import { useState } from "react";

const ROW = 8; // grid-auto-rows height, px
const GAP = 6;
const MAX_TILES = 8;

function Tile({
  thumb,
  index,
  onOpen,
  overlay,
}: {
  thumb: string;
  index: number;
  onOpen(index: number): void;
  overlay: number; // >0 → "+N" overlay on this tile
}) {
  const [span, setSpan] = useState(16);

  return (
    <button
      type="button"
      className="photo-tile"
      style={{ gridRowEnd: `span ${span}` }}
      onClick={() => onOpen(index)}
      data-testid="photo-tile"
    >
      <img
        loading="lazy"
        src={thumb}
        alt=""
        onLoad={(e) => {
          const img = e.currentTarget;
          if (img.naturalWidth === 0) return;
          const h = (img.naturalHeight / img.naturalWidth) * img.clientWidth;
          setSpan(Math.max(8, Math.ceil((h + GAP) / (ROW + GAP))));
        }}
      />
      {overlay > 0 && <span className="photo-more">+{overlay}</span>}
    </button>
  );
}

interface Props {
  thumbs: string[];
  onOpen(index: number): void;
}

/** CSS-grid masonry: fixed small auto-rows, each tile spans rows by aspect ratio. */
export function PhotoGrid({ thumbs, onOpen }: Props) {
  if (thumbs.length === 0) return null;
  const visible = thumbs.slice(0, MAX_TILES);
  const hidden = thumbs.length - visible.length;

  return (
    <div className="photo-grid" data-testid="photo-grid">
      {visible.map((thumb, i) => (
        <Tile
          key={thumb}
          thumb={thumb}
          index={i}
          onOpen={onOpen}
          overlay={i === visible.length - 1 ? hidden : 0}
        />
      ))}
    </div>
  );
}
