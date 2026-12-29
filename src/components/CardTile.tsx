import { useState, type CSSProperties, type PointerEvent } from 'react';
import { getCardDisplayImage, isFoilFinish, type CardRecord } from '../types/tcg';

interface CardTileProps {
  card: CardRecord;
  currencySymbol: string;
  onClick?: () => void;
  draggable?: boolean;
  onDragStart?: (cardId: string) => void;
  showCaptionAlways?: boolean;
}

export function CardTile({
  card,
  currencySymbol,
  onClick,
  draggable = false,
  onDragStart,
  showCaptionAlways = false,
}: CardTileProps) {
  const [tilt, setTilt] = useState({ rx: 0, ry: 0, hx: 50, hy: 50 });
  const isFoil = isFoilFinish(card.finish);
  const imageUrl = getCardDisplayImage(card);

  const handlePointerMove = (e: PointerEvent<HTMLButtonElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const px = (e.clientX - rect.left) / rect.width;
    const py = (e.clientY - rect.top) / rect.height;
    setTilt({
      rx: (0.5 - py) * 9,
      ry: (px - 0.5) * 9,
      hx: Math.round(px * 100),
      hy: Math.round(py * 100),
    });
  };

  const handlePointerLeave = () => {
    setTilt({ rx: 0, ry: 0, hx: 50, hy: 50 });
  };

  const style = {
    transform:
      tilt.rx !== 0 || tilt.ry !== 0
        ? `perspective(680px) rotateX(${tilt.rx}deg) rotateY(${tilt.ry}deg)`
        : undefined,
    '--holo-x': `${tilt.hx}%`,
    '--holo-y': `${tilt.hy}%`,
  } as CSSProperties;

  return (
    <button
      type="button"
      className="card-tile"
      style={style}
      onClick={onClick}
      draggable={draggable}
      onDragStart={(e) => {
        if (!draggable) return;
        e.dataTransfer.setData('text/plain', card.id);
        e.dataTransfer.effectAllowed = 'move';
        onDragStart?.(card.id);
      }}
      onPointerMove={handlePointerMove}
      onPointerLeave={handlePointerLeave}
      aria-label={`Inspect ${card.name} (${card.setName || card.game})`}
    >
      {imageUrl ? (
        <img
          src={imageUrl}
          alt={card.name}
          className="card-tile-img"
          loading="lazy"
          decoding="async"
        />
      ) : (
        <div
          style={{
            width: '100%',
            height: '100%',
            display: 'grid',
            placeItems: 'center',
            padding: '0.75rem',
            textAlign: 'center',
            color: '#f2e8d6',
            fontFamily: 'var(--font-display)',
            fontSize: '0.9rem',
          }}
        >
          {card.name}
        </div>
      )}

      {isFoil && <span className="card-tile-foil-sheen" aria-hidden="true" />}
      <span className="card-tile-sleeve" aria-hidden="true" />

      <div className="card-tile-badges">
        {card.grading.company !== 'None' && (
          <span className="slab-pill">
            {card.grading.company} {card.grading.grade}
          </span>
        )}
        {card.quantity > 1 && <span className="qty-pill">×{card.quantity}</span>}
      </div>

      <div
        className="card-tile-caption"
        style={showCaptionAlways ? { opacity: 1 } : undefined}
      >
        <div className="card-tile-name">{card.name}</div>
        <div className="card-tile-meta">
          <span>{card.cardNumber || card.setCode || card.finish}</span>
          {card.marketPrice !== null && (
            <span>
              {currencySymbol}
              {card.marketPrice.toLocaleString('en-US', { maximumFractionDigits: 0 })}
            </span>
          )}
        </div>
      </div>
    </button>
  );
}
