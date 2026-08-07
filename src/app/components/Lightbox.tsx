import { useEffect, useRef } from "react";

export interface LightboxState {
  photos: string[];
  index: number;
}

interface Props {
  state: LightboxState | null;
  onClose(): void;
  onNavigate(index: number): void;
}

export function Lightbox({ state, onClose, onNavigate }: Props) {
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (state && !dialog.open) dialog.showModal();
    if (!state && dialog.open) dialog.close();
  }, [state]);

  if (!state) {
    return <dialog ref={ref} className="lightbox" onClose={onClose} />;
  }

  const { photos, index } = state;
  const prev = () => onNavigate((index - 1 + photos.length) % photos.length);
  const next = () => onNavigate((index + 1) % photos.length);

  return (
    <dialog
      ref={ref}
      className="lightbox"
      data-testid="lightbox"
      onClose={onClose}
      onClick={(e) => {
        // Click on the backdrop (the dialog element itself) closes.
        if (e.target === ref.current) onClose();
      }}
      onKeyDown={(e) => {
        if (e.key === "ArrowLeft") prev();
        if (e.key === "ArrowRight") next();
      }}
    >
      <div className="lightbox-body">
        <img src={photos[index]} alt="" data-testid="lightbox-image" />
        {photos.length > 1 && (
          <>
            <button
              type="button"
              className="lb-nav lb-prev"
              aria-label="Предыдущее фото"
              data-testid="lightbox-prev"
              onClick={prev}
            >
              ‹
            </button>
            <button
              type="button"
              className="lb-nav lb-next"
              aria-label="Следующее фото"
              data-testid="lightbox-next"
              onClick={next}
            >
              ›
            </button>
          </>
        )}
        <div className="lb-counter" data-testid="lightbox-counter">
          {index + 1} / {photos.length}
        </div>
        <button
          type="button"
          className="lb-close"
          aria-label="Закрыть"
          data-testid="lightbox-close"
          onClick={onClose}
        >
          ✕
        </button>
      </div>
    </dialog>
  );
}
