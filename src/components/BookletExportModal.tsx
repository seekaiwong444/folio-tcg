import { useEffect, useRef, useState } from 'react';
import { Download, Loader2, Printer, X } from 'lucide-react';
import { generateBookletPdf } from '../services/pdfExporter';
import {
  GRID_CONFIG,
  getCardDisplayImage,
  type AppSettings,
  type BinderRecord,
  type BookletArtPreference,
  type BookletExportOptions,
  type BookletLayoutStyle,
  type BookletPaperSize,
  type CardRecord,
} from '../types/tcg';
import { useNativeModalDialog } from '../utils/dialogHelper';

interface BookletExportModalProps {
  open: boolean;
  binders: BinderRecord[];
  cards: CardRecord[];
  settings: AppSettings;
  initialBinderId?: string | 'all';
  onClose: () => void;
  onExportSuccess: (message: string) => void;
}

export function BookletExportModal({
  open,
  binders,
  cards,
  settings,
  initialBinderId = 'all',
  onClose,
  onExportSuccess,
}: BookletExportModalProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  useNativeModalDialog(dialogRef, open, onClose);

  const [binderId, setBinderId] = useState<string | 'all'>(initialBinderId);
  const [layout, setLayout] = useState<BookletLayoutStyle>('binder-spread');
  const [paperSize, setPaperSize] = useState<BookletPaperSize>('letter');
  const [includeCoverPage, setIncludeCoverPage] = useState(true);
  const [includePrices, setIncludePrices] = useState(true);
  const [includeNotes, setIncludeNotes] = useState(true);
  const [artworkMode, setArtworkMode] = useState<BookletArtPreference>('preferred');
  const [customTitle, setCustomTitle] = useState('');
  const [exporting, setExporting] = useState(false);

  useEffect(() => {
    if (open) {
      setBinderId(initialBinderId || (binders[0]?.id ?? 'all'));
      setCustomTitle('');
    }
  }, [open, initialBinderId, binders]);

  const selectedBinder = binderId === 'all' ? null : binders.find((b) => b.id === binderId) ?? null;
  const scopedCards = selectedBinder
    ? cards.filter((c) => c.binderId === selectedBinder.id)
    : cards;

  const previewTitle =
    customTitle.trim() || (selectedBinder ? selectedBinder.name : 'Complete Collection Booklet');
  const gridLayout = selectedBinder?.gridLayout ?? '3x3';
  const gridCfg = GRID_CONFIG[gridLayout];
  const totalValue = scopedCards.reduce(
    (s, c) => s + (c.marketPrice ?? 0) * Math.max(1, c.quantity),
    0
  );

  const handleDownloadPdf = async () => {
    setExporting(true);
    try {
      const options: BookletExportOptions = {
        binderId,
        layout,
        paperSize,
        includeCoverPage,
        includePrices,
        includeNotes,
        artworkMode,
        collectorName: settings.collectorName,
        customTitle: customTitle.trim() || undefined,
      };
      const { blob, filename, pageCount } = await generateBookletPdf({
        binders,
        cards,
        options,
        currencySymbol: settings.currencySymbol,
      });

      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 4000);

      onExportSuccess(`Exported "${filename}" (${pageCount} pages).`);
    } finally {
      setExporting(false);
    }
  };

  return (
    <dialog
      ref={dialogRef}
      id="booklet-export-dialog"
      className="folio-dialog wide"
      aria-labelledby="booklet-export-title"
      {...({ closedby: 'any' } as Record<string, string>)}
    >
      <div className="dialog-head">
        <div>
          <h1 id="booklet-export-title">Printable PDF Booklet Studio</h1>
          <div style={{ fontSize: '0.8rem', color: 'var(--ink-secondary)' }}>
            Generate an archival binder replica or trade-show valuation checklist ready to print or share.
          </div>
        </div>
        <button
          type="button"
          className="btn btn-ghost btn-icon"
          onClick={onClose}
          aria-label="Close PDF studio"
        >
          <X size={18} />
        </button>
      </div>

      <div className="dialog-body">
        <div className="booklet-studio-grid">
          {/* Controls Column */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.9rem' }}>
            <div className="form-field">
              <label className="form-label" htmlFor="pdf-binder-select">
                Collection Scope
              </label>
              <select
                id="pdf-binder-select"
                className="field-select"
                value={binderId}
                onChange={(e) => setBinderId(e.target.value)}
              >
                <option value="all">Entire Collection ({cards.length} cards)</option>
                {binders.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name} ({cards.filter((c) => c.binderId === b.id).length} cards)
                  </option>
                ))}
              </select>
            </div>

            <div className="form-field">
              <span className="form-label">Booklet Layout</span>
              <div className="segmented-control" style={{ width: '100%' }}>
                <button
                  type="button"
                  id="pdf-layout-spread"
                  className="segmented-btn"
                  style={{ flex: 1 }}
                  aria-pressed={layout === 'binder-spread'}
                  onClick={() => setLayout('binder-spread')}
                >
                  Binder Spread
                </button>
                <button
                  type="button"
                  id="pdf-layout-checklist"
                  className="segmented-btn"
                  style={{ flex: 1 }}
                  aria-pressed={layout === 'valuation-checklist'}
                  onClick={() => setLayout('valuation-checklist')}
                >
                  Valuation Checklist
                </button>
              </div>
            </div>

            <div className="form-field">
              <span className="form-label">Paper Size</span>
              <div className="segmented-control" style={{ width: '100%' }}>
                <button
                  type="button"
                  id="pdf-paper-letter"
                  className="segmented-btn"
                  style={{ flex: 1 }}
                  aria-pressed={paperSize === 'letter'}
                  onClick={() => setPaperSize('letter')}
                >
                  US Letter (8.5×11&quot;)
                </button>
                <button
                  type="button"
                  id="pdf-paper-a4"
                  className="segmented-btn"
                  style={{ flex: 1 }}
                  aria-pressed={paperSize === 'a4'}
                  onClick={() => setPaperSize('a4')}
                >
                  ISO A4 (210×297mm)
                </button>
              </div>
            </div>

            <div className="form-field">
              <label className="form-label" htmlFor="pdf-title-input">
                Custom Booklet Title (Optional)
              </label>
              <input
                id="pdf-title-input"
                className="field-input"
                placeholder={previewTitle}
                value={customTitle}
                onChange={(e) => setCustomTitle(e.target.value)}
              />
            </div>

            <div className="form-field">
              <label className="form-label" htmlFor="pdf-artwork-select">
                Artwork Source
              </label>
              <select
                id="pdf-artwork-select"
                className="field-select"
                value={artworkMode}
                onChange={(e) => setArtworkMode(e.target.value as BookletArtPreference)}
              >
                <option value="preferred">Card&apos;s Preferred Artwork</option>
                <option value="official">Official Catalog Art Only</option>
                <option value="scanned">My Scanned Photos First</option>
              </select>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem', paddingTop: '0.2rem' }}>
              <label style={{ display: 'flex', alignItems: 'center', gap: '0.55rem', fontSize: '0.86rem', cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={includeCoverPage}
                  onChange={(e) => setIncludeCoverPage(e.target.checked)}
                />
                Include Archival Cover Page &amp; Game Index
              </label>
              <label style={{ display: 'flex', alignItems: 'center', gap: '0.55rem', fontSize: '0.86rem', cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={includePrices}
                  onChange={(e) => setIncludePrices(e.target.checked)}
                />
                Include Market Prices &amp; Portfolio Totals
              </label>
              {layout === 'valuation-checklist' && (
                <label style={{ display: 'flex', alignItems: 'center', gap: '0.55rem', fontSize: '0.86rem', cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    checked={includeNotes}
                    onChange={(e) => setIncludeNotes(e.target.checked)}
                  />
                  Include Archivist Notes per Row
                </label>
              )}
            </div>
          </div>

          {/* Live Sheet Preview */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.7rem' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.78rem', color: 'var(--ink-secondary)' }}>
              <span className="font-mono">
                LIVE PREVIEW • {paperSize.toUpperCase()} • {scopedCards.length} CARDS
              </span>
              {includePrices && (
                <span className="font-mono">
                  Total: {settings.currencySymbol}
                  {totalValue.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                </span>
              )}
            </div>

            <div className="booklet-preview-sheet" aria-label="Booklet page preview">
              <div className="preview-cover-band" />
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: '0.5rem' }}>
                <div style={{ fontFamily: 'var(--font-display)', fontWeight: 700, fontSize: '1.02rem' }}>
                  {previewTitle}
                </div>
                <div style={{ fontFamily: 'var(--font-mono)', fontSize: '0.68rem', color: '#7a6c5e' }}>
                  {layout === 'binder-spread' ? `${gridLayout.toUpperCase()} SHEET 1` : 'CHECKLIST PG 1'}
                </div>
              </div>

              {layout === 'binder-spread' ? (
                <div
                  className="preview-mini-grid"
                  style={{
                    gridTemplateColumns: `repeat(${gridCfg.cols}, minmax(0, 1fr))`,
                    gridTemplateRows: `repeat(${gridCfg.rows}, minmax(0, 1fr))`,
                  }}
                >
                  {Array.from({ length: gridCfg.perPage }, (_, idx) => {
                    const card = scopedCards[idx];
                    const img = card ? getCardDisplayImage(card) : undefined;
                    return (
                      <div key={idx} className="preview-mini-cell">
                        {card && img ? (
                          <>
                            <img src={img} alt="" />
                            <span>{card.name}</span>
                          </>
                        ) : (
                          <span style={{ opacity: 0.45 }}>Pocket {idx + 1}</span>
                        )}
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem', flex: 1, overflow: 'hidden' }}>
                  {scopedCards.slice(0, 8).map((card) => (
                    <div
                      key={card.id}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: '0.5rem',
                        padding: '0.28rem 0.4rem',
                        borderBottom: '1px solid #dfd3c0',
                        fontSize: '0.72rem',
                      }}
                    >
                      <span style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', minWidth: 0 }}>
                        <span>☐</span>
                        <strong style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                          {card.name}
                        </strong>
                        <span style={{ color: '#7c6d5c', fontSize: '0.64rem' }}>
                          {card.setCode} {card.cardNumber}
                        </span>
                      </span>
                      <span className="font-mono" style={{ fontSize: '0.68rem', flexShrink: 0 }}>
                        {card.grading.company !== 'None'
                          ? `${card.grading.company} ${card.grading.grade}`
                          : card.condition}
                        {includePrices && card.marketPrice !== null
                          ? ` • ${settings.currencySymbol}${card.marketPrice.toFixed(2)}`
                          : ''}
                      </span>
                    </div>
                  ))}
                  {scopedCards.length > 8 && (
                    <div style={{ fontSize: '0.7rem', color: '#7c6d5c', textAlign: 'center', paddingTop: '0.2rem' }}>
                      + {scopedCards.length - 8} more cards across additional booklet pages…
                    </div>
                  )}
                </div>
              )}

              <div
                style={{
                  borderTop: '1px solid #dfd3c0',
                  paddingTop: '0.35rem',
                  display: 'flex',
                  justifyContent: 'space-between',
                  fontSize: '0.65rem',
                  color: '#7c6d5c',
                  fontStyle: 'italic',
                }}
              >
                <span>Cataloged by {settings.collectorName || 'Archivist'}</span>
                <span>FolioTCG Archival Booklet</span>
              </div>
            </div>
          </div>
        </div>
      </div>

      <div className="dialog-foot">
        <button type="button" className="btn btn-ghost" onClick={onClose}>
          Close
        </button>
        <button
          type="button"
          className="btn"
          onClick={() => window.print()}
          title="Print current view via browser print dialog"
        >
          <Printer size={15} />
          <span>Browser Print</span>
        </button>
        <button
          type="button"
          id="download-pdf-booklet-btn"
          className="btn btn-primary"
          disabled={exporting || scopedCards.length === 0}
          onClick={() => void handleDownloadPdf()}
        >
          {exporting ? <Loader2 size={15} /> : <Download size={15} />}
          <span>{exporting ? 'Generating PDF…' : 'Download PDF Booklet'}</span>
        </button>
      </div>
    </dialog>
  );
}
