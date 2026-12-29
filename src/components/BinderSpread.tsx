import { useEffect, useState } from 'react';
import {
  ArrowLeft,
  Camera,
  ChevronLeft,
  ChevronRight,
  FilePlus2,
  Pencil,
  Plus,
  Printer,
} from 'lucide-react';
import {
  GRID_CONFIG,
  type BinderRecord,
  type CardRecord,
  type GridLayout,
} from '../types/tcg';
import { CardTile } from './CardTile';
import { runDirectionalTransition } from '../utils/dialogHelper';

interface BinderSpreadProps {
  binder: BinderRecord;
  cards: CardRecord[];
  unslottedCards: CardRecord[];
  currencySymbol: string;
  onBack: () => void;
  onSelectCard: (card: CardRecord) => void;
  onChangeGridLayout: (binder: BinderRecord, layout: GridLayout) => void;
  onAddPages: (binder: BinderRecord) => void;
  onEditBinder: (binder: BinderRecord) => void;
  onPrintBinder: (binderId: string) => void;
  onScanIntoSlot: (binderId: string, pageIndex: number, slotIndex: number) => void;
  onMoveCardToSlot: (
    cardId: string,
    binderId: string,
    pageIndex: number,
    slotIndex: number
  ) => void;
}

export function BinderSpread({
  binder,
  cards,
  unslottedCards,
  currencySymbol,
  onBack,
  onSelectCard,
  onChangeGridLayout,
  onAddPages,
  onEditBinder,
  onPrintBinder,
  onScanIntoSlot,
  onMoveCardToSlot,
}: BinderSpreadProps) {
  // Spread index: each spread shows 2 pages on desktop (even leftPage, odd rightPage)
  const [spreadStartPage, setSpreadStartPage] = useState(0);
  const [dragOverKey, setDragOverKey] = useState<string | null>(null);
  const [slotPickerTarget, setSlotPickerTarget] = useState<{
    pageIndex: number;
    slotIndex: number;
  } | null>(null);

  const binderCards = cards.filter((c) => c.binderId === binder.id);
  const highestPopulatedPage = binderCards.reduce((m, c) => Math.max(m, c.pageIndex ?? 0), 0);
  const totalPages = Math.max(2, binder.pageCount, highestPopulatedPage + 1);
  // Keep even number of pages for clean two-page spreads
  const spreadPagesCount = totalPages % 2 === 0 ? totalPages : totalPages + 1;
  const maxSpreadStart = Math.max(0, spreadPagesCount - 2);

  useEffect(() => {
    setSpreadStartPage(0);
    setSlotPickerTarget(null);
  }, [binder.id]);

  const goSpread = (nextStart: number) => {
    const clamped = Math.max(0, Math.min(maxSpreadStart, nextStart));
    if (clamped === spreadStartPage) return;
    const direction = clamped > spreadStartPage ? 'forward' : 'backward';
    runDirectionalTransition(() => {
      setSpreadStartPage(clamped);
    }, direction);
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)) return;
      if (document.querySelector('dialog[open]')) return;
      if (e.key === 'ArrowRight') {
        goSpread(spreadStartPage + 2);
      } else if (e.key === 'ArrowLeft') {
        goSpread(spreadStartPage - 2);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  const { perPage } = GRID_CONFIG[binder.gridLayout];
  const binderValue = binderCards.reduce(
    (sum, c) => sum + (c.marketPrice ?? 0) * Math.max(1, c.quantity),
    0
  );

  const getCardAt = (pageIndex: number, slotIndex: number): CardRecord | undefined =>
    binderCards.find((c) => c.pageIndex === pageIndex && c.slotIndex === slotIndex);

  const renderPage = (pageIndex: number) => {
    const pageCardsCount = binderCards.filter((c) => c.pageIndex === pageIndex).length;

    return (
      <div className="folio-page" key={`page-${pageIndex}`}>
        <div className="folio-page-header">
          <span>
            Sheet {pageIndex + 1} • {pageCardsCount}/{perPage} filled
          </span>
          <span>{binder.spineLabel}</span>
        </div>

        <div className={`pocket-grid pocket-grid-${binder.gridLayout}`}>
          {Array.from({ length: perPage }, (_, slotIndex) => {
            const card = getCardAt(pageIndex, slotIndex);
            const pocketKey = `${pageIndex}:${slotIndex}`;
            const isDragOver = dragOverKey === pocketKey;

            return (
              <div
                key={pocketKey}
                className={`binder-pocket ${isDragOver ? 'drag-over' : ''}`}
                onDragOver={(e) => {
                  e.preventDefault();
                  e.dataTransfer.dropEffect = 'move';
                  if (dragOverKey !== pocketKey) setDragOverKey(pocketKey);
                }}
                onDragLeave={() => {
                  if (dragOverKey === pocketKey) setDragOverKey(null);
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  setDragOverKey(null);
                  const draggedCardId = e.dataTransfer.getData('text/plain');
                  if (draggedCardId) {
                    onMoveCardToSlot(draggedCardId, binder.id, pageIndex, slotIndex);
                  }
                }}
              >
                {card ? (
                  <CardTile
                    card={card}
                    currencySymbol={currencySymbol}
                    draggable
                    onClick={() => onSelectCard(card)}
                  />
                ) : (
                  <button
                    type="button"
                    className="empty-pocket-btn"
                    onClick={() => {
                      if (unslottedCards.length > 0) {
                        setSlotPickerTarget({ pageIndex, slotIndex });
                      } else {
                        onScanIntoSlot(binder.id, pageIndex, slotIndex);
                      }
                    }}
                    title="Click to scan or place a card in this pocket"
                  >
                    <Plus size={16} />
                    <span>Pocket {slotIndex + 1}</span>
                  </button>
                )}
              </div>
            );
          })}
        </div>
      </div>
    );
  };

  const spreadIndices = Array.from(
    { length: Math.ceil(spreadPagesCount / 2) },
    (_, i) => i * 2
  );

  return (
    <section aria-labelledby="open-binder-heading">
      <div className="binder-toolbar">
        <div className="binder-toolbar-left">
          <button type="button" id="back-to-shelf-btn" className="btn" onClick={onBack}>
            <ArrowLeft size={16} />
            <span>Library</span>
          </button>
          <div>
            <h1 id="open-binder-heading" style={{ fontSize: 'clamp(1.3rem, 2.2vw, 1.75rem)' }}>
              {binder.name}
            </h1>
            <div style={{ fontSize: '0.82rem', color: 'var(--ink-secondary)' }}>
              {binderCards.length} cards • Est.{' '}
              <span className="font-mono">
                {currencySymbol}
                {binderValue.toLocaleString('en-US', {
                  minimumFractionDigits: 2,
                  maximumFractionDigits: 2,
                })}
              </span>{' '}
              • Drag cards between pockets to reorganize
            </div>
          </div>
        </div>

        <div className="binder-toolbar-right">
          <div className="segmented-control" role="group" aria-label="Pocket grid layout">
            {(['2x2', '3x3', '4x3'] as GridLayout[]).map((layout) => (
              <button
                key={layout}
                type="button"
                id={`grid-btn-${layout}`}
                className="segmented-btn"
                aria-pressed={binder.gridLayout === layout}
                onClick={() => onChangeGridLayout(binder, layout)}
              >
                {layout.replace('x', '×')}
              </button>
            ))}
          </div>

          <button
            type="button"
            className="btn"
            onClick={() => onEditBinder(binder)}
            title="Edit binder cover and label"
          >
            <Pencil size={15} />
            <span>Cover</span>
          </button>

          <button
            type="button"
            className="btn"
            onClick={() => onPrintBinder(binder.id)}
            title="Export this binder as a printable PDF booklet"
          >
            <Printer size={15} />
            <span>Export PDF</span>
          </button>

          <button
            type="button"
            className="btn btn-primary"
            onClick={() => onScanIntoSlot(binder.id, spreadStartPage, 0)}
          >
            <Camera size={15} />
            <span>Scan into Binder</span>
          </button>
        </div>
      </div>

      {slotPickerTarget && (
        <div
          style={{
            marginBottom: '1rem',
            padding: '0.85rem 1.1rem',
            borderRadius: 'var(--radius-md)',
            background: 'var(--bg-surface)',
            border: '1px solid var(--brass)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: '0.75rem',
          }}
        >
          <div>
            <strong>
              Fill Sheet {slotPickerTarget.pageIndex + 1}, Pocket {slotPickerTarget.slotIndex + 1}
            </strong>
            <div style={{ fontSize: '0.82rem', color: 'var(--ink-secondary)' }}>
              Scan a new card directly here or pick one of your {unslottedCards.length} unslotted Vault cards.
            </div>
          </div>
          <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', alignItems: 'center' }}>
            <select
              className="field-select compact"
              defaultValue=""
              aria-label="Choose unslotted card to place"
              onChange={(e) => {
                if (!e.target.value) return;
                onMoveCardToSlot(
                  e.target.value,
                  binder.id,
                  slotPickerTarget.pageIndex,
                  slotPickerTarget.slotIndex
                );
                setSlotPickerTarget(null);
              }}
            >
              <option value="">Place from Vault…</option>
              {unslottedCards.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} ({c.setCode || c.game})
                </option>
              ))}
            </select>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={() => {
                onScanIntoSlot(binder.id, slotPickerTarget.pageIndex, slotPickerTarget.slotIndex);
                setSlotPickerTarget(null);
              }}
            >
              <Camera size={14} />
              <span>Scan New Card</span>
            </button>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => setSlotPickerTarget(null)}
            >
              Dismiss
            </button>
          </div>
        </div>
      )}

      <div
        className={`folio-book-stage cover-${binder.coverTheme} tex-${binder.coverTexture}`}
      >
        <div className="folio-spread">
          {renderPage(spreadStartPage)}
          <div className="folio-spine-gutter" aria-hidden="true">
            <span className="binder-ring" />
            <span className="binder-ring" />
            <span className="binder-ring" />
          </div>
          {renderPage(spreadStartPage + 1)}
        </div>
      </div>

      <div className="spread-pager">
        <button
          type="button"
          id="prev-spread-btn"
          className="btn"
          disabled={spreadStartPage === 0}
          onClick={() => goSpread(spreadStartPage - 2)}
        >
          <ChevronLeft size={16} />
          <span>Previous Spread</span>
        </button>

        <div className="page-pills">
          {spreadIndices.map((startIdx) => (
            <button
              key={startIdx}
              type="button"
              className={`page-pill ${spreadStartPage === startIdx ? 'active' : ''}`}
              onClick={() => goSpread(startIdx)}
            >
              {startIdx + 1}–{startIdx + 2}
            </button>
          ))}
          <button
            type="button"
            id="add-spread-pages-btn"
            className="btn btn-sm"
            onClick={() => {
              onAddPages(binder);
              runDirectionalTransition(() => {
                setSpreadStartPage(spreadPagesCount);
              }, 'forward');
            }}
            title="Append 2 new blank archival sheets to this binder"
          >
            <FilePlus2 size={14} />
            <span>+ 2 Sheets</span>
          </button>
        </div>

        <button
          type="button"
          id="next-spread-btn"
          className="btn"
          disabled={spreadStartPage >= maxSpreadStart}
          onClick={() => goSpread(spreadStartPage + 2)}
        >
          <span>Next Spread</span>
          <ChevronRight size={16} />
        </button>
      </div>
    </section>
  );
}
