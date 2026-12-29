import { BookPlus, Pencil, Printer, Trash2 } from 'lucide-react';
import {
  GAME_LABELS,
  GRID_CONFIG,
  getCardDisplayImage,
  type BinderRecord,
  type CardRecord,
} from '../types/tcg';

interface BinderShelfProps {
  binders: BinderRecord[];
  cards: CardRecord[];
  currencySymbol: string;
  onOpenBinder: (binderId: string) => void;
  onCreateBinder: () => void;
  onEditBinder: (binder: BinderRecord) => void;
  onDeleteBinder: (binder: BinderRecord) => void;
  onPrintBinder: (binderId: string) => void;
  onOpenScanner: () => void;
}

export function BinderShelf({
  binders,
  cards,
  currencySymbol,
  onOpenBinder,
  onCreateBinder,
  onEditBinder,
  onDeleteBinder,
  onPrintBinder,
  onOpenScanner,
}: BinderShelfProps) {
  const totalCopies = cards.reduce((sum, c) => sum + Math.max(1, c.quantity), 0);
  const totalMarket = cards.reduce(
    (sum, c) => sum + (c.marketPrice ?? 0) * Math.max(1, c.quantity),
    0
  );
  const totalCost = cards.reduce(
    (sum, c) => sum + (c.purchasePrice ?? 0) * Math.max(1, c.quantity),
    0
  );
  const netGain = totalMarket - totalCost;
  const gradedCount = cards.filter((c) => c.grading.company !== 'None').length;

  return (
    <section aria-labelledby="shelf-heading">
      <div className="section-bar">
        <div>
          <h1 id="shelf-heading">Collector&apos;s Folio Library</h1>
          <p className="section-subtitle">
            Select a binder to turn archival pages, reorder pockets, or scan new cards directly into empty sleeves.
          </p>
        </div>
        <div style={{ display: 'flex', gap: '0.55rem', flexWrap: 'wrap' }}>
          <button
            type="button"
            id="create-binder-header-btn"
            className="btn"
            onClick={onCreateBinder}
          >
            <BookPlus size={16} />
            <span>New Binder</span>
          </button>
          <button
            type="button"
            className="btn btn-primary"
            onClick={onOpenScanner}
          >
            <span>Scan Card into Folio</span>
          </button>
        </div>
      </div>

      <div className="ledger-ribbon" aria-label="Collection summary">
        <div className="ledger-stat">
          <span className="ledger-label">Binders</span>
          <span className="ledger-value">{binders.length}</span>
        </div>
        <div className="ledger-stat">
          <span className="ledger-label">Cataloged Cards</span>
          <span className="ledger-value">
            {cards.length} <span style={{ fontSize: '0.78rem', opacity: 0.72 }}>({totalCopies} copies)</span>
          </span>
        </div>
        <div className="ledger-stat">
          <span className="ledger-label">Graded Slabs</span>
          <span className="ledger-value">{gradedCount}</span>
        </div>
        <div className="ledger-stat">
          <span className="ledger-label">Est. Market Value</span>
          <span className="ledger-value">
            {currencySymbol}
            {totalMarket.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
          </span>
        </div>
        {totalCost > 0 && (
          <div className="ledger-stat">
            <span className="ledger-label">Unrealized P/L</span>
            <span className={`ledger-value ${netGain >= 0 ? 'positive' : 'negative'}`}>
              {netGain >= 0 ? '+' : '-'}
              {currencySymbol}
              {Math.abs(netGain).toLocaleString('en-US', {
                minimumFractionDigits: 2,
                maximumFractionDigits: 2,
              })}
            </span>
          </div>
        )}
      </div>

      <div className="binder-shelf-grid">
        {binders.map((binder) => {
          const binderCards = cards.filter((c) => c.binderId === binder.id);
          const binderValue = binderCards.reduce(
            (sum, c) => sum + (c.marketPrice ?? 0) * Math.max(1, c.quantity),
            0
          );
          const previewThumbs = binderCards
            .slice(0, 4)
            .map((c) => ({ id: c.id, name: c.name, src: getCardDisplayImage(c) }))
            .filter((t) => Boolean(t.src));

          return (
            <article
              key={binder.id}
              className={`binder-book-card cover-${binder.coverTheme} tex-${binder.coverTexture}`}
              onClick={() => onOpenBinder(binder.id)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  onOpenBinder(binder.id);
                }
              }}
              tabIndex={0}
              role="button"
              id={`binder-card-${binder.id}`}
              aria-label={`Open binder ${binder.name}`}
            >
              <div
                className="binder-book-actions"
                onClick={(e) => e.stopPropagation()}
                onKeyDown={(e) => e.stopPropagation()}
              >
                <button
                  type="button"
                  className="binder-book-action-btn"
                  title="Export binder PDF booklet"
                  aria-label={`Export ${binder.name} as PDF booklet`}
                  onClick={() => onPrintBinder(binder.id)}
                >
                  <Printer size={14} />
                </button>
                <button
                  type="button"
                  className="binder-book-action-btn"
                  title="Customize binder cover & layout"
                  aria-label={`Edit ${binder.name}`}
                  onClick={() => onEditBinder(binder)}
                >
                  <Pencil size={14} />
                </button>
                <button
                  type="button"
                  className="binder-book-action-btn"
                  title="Delete binder (keeps cards in Vault)"
                  aria-label={`Delete ${binder.name}`}
                  onClick={() => onDeleteBinder(binder)}
                >
                  <Trash2 size={14} />
                </button>
              </div>

              <div className="binder-book-spine-tag">
                {binder.spineLabel || 'ARCHIVAL FOLIO'}
              </div>

              <div className="binder-book-plate">
                <h2 className="binder-book-title">{binder.name}</h2>
                {binder.subtitle && <p className="binder-book-subtitle">{binder.subtitle}</p>}
              </div>

              <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap', fontSize: '0.72rem', opacity: 0.88 }}>
                <span>
                  {binder.gameFocus === 'mixed' ? 'Multi-TCG' : GAME_LABELS[binder.gameFocus]}
                </span>
                <span>•</span>
                <span>{GRID_CONFIG[binder.gridLayout].label}</span>
              </div>

              {previewThumbs.length > 0 && (
                <div className="binder-book-thumbs" aria-hidden="true">
                  {previewThumbs.map((thumb) => (
                    <img
                      key={thumb.id}
                      src={thumb.src}
                      alt=""
                      className="binder-mini-thumb"
                      loading="lazy"
                    />
                  ))}
                  {binderCards.length > 4 && (
                    <span className="font-mono" style={{ fontSize: '0.72rem', opacity: 0.85 }}>
                      +{binderCards.length - 4}
                    </span>
                  )}
                </div>
              )}

              <div className="binder-book-footer">
                <span>
                  {binderCards.length} {binderCards.length === 1 ? 'card' : 'cards'} • {binder.pageCount}{' '}
                  {binder.pageCount === 1 ? 'sheet' : 'sheets'}
                </span>
                <span>
                  {currencySymbol}
                  {binderValue.toLocaleString('en-US', { maximumFractionDigits: 0 })}
                </span>
              </div>
            </article>
          );
        })}

        <button
          type="button"
          id="new-binder-shelf-btn"
          className="new-binder-slot"
          onClick={onCreateBinder}
        >
          <BookPlus size={28} strokeWidth={1.6} />
          <strong style={{ fontFamily: 'var(--font-display)', fontSize: '1.12rem' }}>
            Create Custom Binder
          </strong>
          <span style={{ fontSize: '0.84rem', textAlign: 'center', maxWidth: '220px' }}>
            Pick leather, linen, or velvet covers, spine embossing, and 2×2, 3×3, or 4×3 pockets.
          </span>
        </button>
      </div>
    </section>
  );
}
