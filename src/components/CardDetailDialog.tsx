import { useEffect, useRef, useState } from 'react';
import { Trash2, X } from 'lucide-react';
import {
  CARD_CONDITIONS,
  CARD_FINISHES,
  GAME_LABELS,
  GRADING_COMPANIES,
  GRID_CONFIG,
  PRESET_TAGS,
  type BinderRecord,
  type CardCondition,
  type CardFinish,
  type CardRecord,
  type GradingCompany,
  type PreferredArtwork,
  type TcgGame,
} from '../types/tcg';
import { CardTile } from './CardTile';
import { useNativeModalDialog } from '../utils/dialogHelper';

interface CardDetailDialogProps {
  card: CardRecord | null;
  binders: BinderRecord[];
  currencySymbol: string;
  onClose: () => void;
  onSave: (updated: CardRecord, slotChanged: boolean) => void;
  onDelete: (cardId: string) => void;
}

export function CardDetailDialog({
  card,
  binders,
  currencySymbol,
  onClose,
  onSave,
  onDelete,
}: CardDetailDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  useNativeModalDialog(dialogRef, Boolean(card), onClose);

  const [cardName, setCardName] = useState('');
  const [game, setGame] = useState<TcgGame>('pokemon');
  const [setName, setSetName] = useState('');
  const [setCode, setSetCode] = useState('');
  const [cardNumber, setCardNumber] = useState('');
  const [rarity, setRarity] = useState('');
  const [finish, setFinish] = useState<CardFinish>('Normal');
  const [condition, setCondition] = useState<CardCondition>('NM');
  const [gradingCompany, setGradingCompany] = useState<GradingCompany>('None');
  const [grade, setGrade] = useState('');
  const [certNumber, setCertNumber] = useState('');
  const [quantity, setQuantity] = useState(1);
  const [purchasePrice, setPurchasePrice] = useState('');
  const [marketPrice, setMarketPrice] = useState('');
  const [tags, setTags] = useState<string[]>([]);
  const [notes, setNotes] = useState('');
  const [preferredImage, setPreferredImage] = useState<PreferredArtwork>('official');
  const [binderId, setBinderId] = useState<string>('');
  const [pageIndex, setPageIndex] = useState<number>(0);
  const [slotIndex, setSlotIndex] = useState<number>(0);
  const [confirmDelete, setConfirmDelete] = useState(false);

  useEffect(() => {
    if (!card) return;
    setCardName(card.name);
    setGame(card.game);
    setSetName(card.setName);
    setSetCode(card.setCode);
    setCardNumber(card.cardNumber);
    setRarity(card.rarity);
    setFinish(card.finish);
    setCondition(card.condition);
    setGradingCompany(card.grading.company);
    setGrade(card.grading.grade);
    setCertNumber(card.grading.certNumber || '');
    setQuantity(card.quantity);
    setPurchasePrice(card.purchasePrice !== null ? String(card.purchasePrice) : '');
    setMarketPrice(card.marketPrice !== null ? String(card.marketPrice) : '');
    setTags(card.tags);
    setNotes(card.notes);
    setPreferredImage(card.preferredImage);
    setBinderId(card.binderId || '');
    setPageIndex(card.pageIndex ?? 0);
    setSlotIndex(card.slotIndex ?? 0);
    setConfirmDelete(false);
  }, [card]);

  if (!card) {
    return <dialog ref={dialogRef} className="folio-dialog wide" aria-hidden="true" />;
  }

  const parsedMarket = marketPrice.trim() ? Number.parseFloat(marketPrice) : null;
  const parsedPurchase = purchasePrice.trim() ? Number.parseFloat(purchasePrice) : null;
  const pnl =
    parsedMarket !== null &&
    parsedPurchase !== null &&
    Number.isFinite(parsedMarket) &&
    Number.isFinite(parsedPurchase)
      ? (parsedMarket - parsedPurchase) * Math.max(1, quantity)
      : null;

  const selectedBinder = binders.find((b) => b.id === binderId);
  const maxSlots = selectedBinder ? GRID_CONFIG[selectedBinder.gridLayout].perPage : 9;

  const previewCard: CardRecord = {
    ...card,
    name: cardName,
    game,
    setName,
    setCode,
    cardNumber,
    rarity,
    finish,
    condition,
    grading: { company: gradingCompany, grade, certNumber },
    quantity,
    marketPrice: parsedMarket !== null && Number.isFinite(parsedMarket) ? parsedMarket : null,
    preferredImage,
  };

  const toggleTag = (tag: string) => {
    setTags((prev) => (prev.includes(tag) ? prev.filter((t) => t !== tag) : [...prev, tag]));
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const nextBinderId = binderId || null;
    const nextPage = nextBinderId ? pageIndex : null;
    const nextSlot = nextBinderId ? Math.min(slotIndex, maxSlots - 1) : null;
    const slotChanged =
      nextBinderId !== card.binderId ||
      nextPage !== card.pageIndex ||
      nextSlot !== card.slotIndex;

    const updated: CardRecord = {
      ...card,
      name: cardName.trim() || card.name,
      game,
      setName: setName.trim(),
      setCode: setCode.trim().toUpperCase(),
      cardNumber: cardNumber.trim(),
      rarity: rarity.trim(),
      finish,
      condition,
      grading: {
        company: gradingCompany,
        grade: gradingCompany === 'None' ? '' : grade.trim(),
        certNumber: gradingCompany === 'None' ? undefined : certNumber.trim() || undefined,
      },
      quantity: Math.max(1, quantity),
      purchasePrice:
        parsedPurchase !== null && Number.isFinite(parsedPurchase) ? parsedPurchase : null,
      marketPrice: parsedMarket !== null && Number.isFinite(parsedMarket) ? parsedMarket : null,
      tags,
      notes: notes.trim(),
      preferredImage,
      binderId: nextBinderId,
      pageIndex: nextPage,
      slotIndex: nextSlot,
      updatedAt: new Date().toISOString(),
    };
    onSave(updated, slotChanged);
    onClose();
  };

  return (
    <dialog
      ref={dialogRef}
      id="card-detail-dialog"
      className="folio-dialog wide"
      aria-labelledby="card-detail-title"
      {...({ closedby: 'any' } as Record<string, string>)}
    >
      <div className="dialog-head">
        <div>
          <h1 id="card-detail-title">{cardName || card.name}</h1>
          <div style={{ fontSize: '0.8rem', color: 'var(--ink-secondary)' }}>
            {GAME_LABELS[game]} • {setName || setCode || 'Archival Entry'} {cardNumber && `#${cardNumber}`}
          </div>
        </div>
        <button
          type="button"
          className="btn btn-ghost btn-icon"
          onClick={onClose}
          aria-label="Close card inspector"
        >
          <X size={18} />
        </button>
      </div>

      <form onSubmit={handleSubmit}>
        <div className="dialog-body">
          <div className="inspector-grid">
            <div>
              <div className="inspector-card-stage">
                <CardTile card={previewCard} currencySymbol={currencySymbol} showCaptionAlways />
              </div>

              {card.scannedImageDataUrl && card.officialImageUrl && (
                <div style={{ marginTop: '0.85rem', display: 'flex', justifyContent: 'center' }}>
                  <div className="segmented-control" role="group" aria-label="Displayed artwork">
                    <button
                      type="button"
                      className="segmented-btn"
                      aria-pressed={preferredImage === 'official'}
                      onClick={() => setPreferredImage('official')}
                    >
                      Official Art
                    </button>
                    <button
                      type="button"
                      className="segmented-btn"
                      aria-pressed={preferredImage === 'scanned'}
                      onClick={() => setPreferredImage('scanned')}
                    >
                      My Scanned Photo
                    </button>
                  </div>
                </div>
              )}

              {pnl !== null && (
                <div
                  style={{
                    marginTop: '0.85rem',
                    padding: '0.65rem 0.85rem',
                    borderRadius: 'var(--radius-md)',
                    background: 'var(--bg-recessed)',
                    border: '1px solid var(--border-subtle)',
                    textAlign: 'center',
                    fontFamily: 'var(--font-mono)',
                    fontSize: '0.82rem',
                  }}
                >
                  <div style={{ color: 'var(--ink-muted)', fontSize: '0.7rem' }}>
                    EST. GAIN / LOSS (×{quantity})
                  </div>
                  <strong
                    style={{
                      color: pnl >= 0 ? 'var(--success)' : 'var(--danger)',
                      fontSize: '0.96rem',
                    }}
                  >
                    {pnl >= 0 ? '+' : '-'}
                    {currencySymbol}
                    {Math.abs(pnl).toLocaleString('en-US', {
                      minimumFractionDigits: 2,
                      maximumFractionDigits: 2,
                    })}
                  </strong>
                </div>
              )}
            </div>

            <div className="form-grid">
              <div className="form-field full">
                <label className="form-label" htmlFor="edit-card-name">
                  Card Name
                </label>
                <input
                  id="edit-card-name"
                  className="field-input"
                  value={cardName}
                  onChange={(e) => setCardName(e.target.value)}
                  required
                />
              </div>

              <div className="form-field">
                <label className="form-label" htmlFor="edit-card-game">
                  Game
                </label>
                <select
                  id="edit-card-game"
                  className="field-select"
                  value={game}
                  onChange={(e) => setGame(e.target.value as TcgGame)}
                >
                  <option value="onepiece">One Piece Card Game</option>
                  <option value="pokemon">Pokémon TCG</option>
                  <option value="mtg">Magic: The Gathering</option>
                  <option value="yugioh">Yu-Gi-Oh!</option>
                  <option value="custom">Custom / Archive</option>
                </select>
              </div>

              <div className="form-field">
                <label className="form-label" htmlFor="edit-card-rarity">
                  Rarity
                </label>
                <input
                  id="edit-card-rarity"
                  className="field-input"
                  value={rarity}
                  onChange={(e) => setRarity(e.target.value)}
                />
              </div>

              <div className="form-field">
                <label className="form-label" htmlFor="edit-card-set">
                  Set Name
                </label>
                <input
                  id="edit-card-set"
                  className="field-input"
                  value={setName}
                  onChange={(e) => setSetName(e.target.value)}
                />
              </div>

              <div className="form-field">
                <label className="form-label" htmlFor="edit-card-number">
                  Set Code / Card #
                </label>
                <div style={{ display: 'flex', gap: '0.4rem' }}>
                  <input
                    className="field-input font-mono"
                    style={{ width: '42%' }}
                    placeholder="CODE"
                    value={setCode}
                    onChange={(e) => setSetCode(e.target.value)}
                  />
                  <input
                    id="edit-card-number"
                    className="field-input font-mono"
                    placeholder="004/102"
                    value={cardNumber}
                    onChange={(e) => setCardNumber(e.target.value)}
                  />
                </div>
              </div>

              <div className="form-field">
                <label className="form-label" htmlFor="edit-card-finish">
                  Finish / Edition
                </label>
                <select
                  id="edit-card-finish"
                  className="field-select"
                  value={finish}
                  onChange={(e) => setFinish(e.target.value as CardFinish)}
                >
                  {CARD_FINISHES.map((f) => (
                    <option key={f} value={f}>
                      {f}
                    </option>
                  ))}
                </select>
              </div>

              <div className="form-field">
                <label className="form-label" htmlFor="edit-card-condition">
                  Condition
                </label>
                <select
                  id="edit-card-condition"
                  className="field-select"
                  value={condition}
                  onChange={(e) => setCondition(e.target.value as CardCondition)}
                >
                  {CARD_CONDITIONS.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>

              <div className="form-field">
                <label className="form-label" htmlFor="edit-card-grading">
                  Grading Slab
                </label>
                <div style={{ display: 'flex', gap: '0.4rem' }}>
                  <select
                    id="edit-card-grading"
                    className="field-select"
                    value={gradingCompany}
                    onChange={(e) => setGradingCompany(e.target.value as GradingCompany)}
                  >
                    {GRADING_COMPANIES.map((co) => (
                      <option key={co} value={co}>
                        {co === 'None' ? 'Raw / Ungraded' : co}
                      </option>
                    ))}
                  </select>
                  {gradingCompany !== 'None' && (
                    <input
                      className="field-input font-mono"
                      style={{ width: '90px' }}
                      placeholder="10"
                      value={grade}
                      onChange={(e) => setGrade(e.target.value)}
                      aria-label="Numeric grade"
                    />
                  )}
                </div>
              </div>

              <div className="form-field">
                <label className="form-label" htmlFor="edit-card-qty">
                  Quantity
                </label>
                <input
                  id="edit-card-qty"
                  type="number"
                  min={1}
                  max={999}
                  className="field-input font-mono"
                  value={quantity}
                  onChange={(e) => setQuantity(Math.max(1, Number.parseInt(e.target.value || '1', 10)))}
                />
              </div>

              {gradingCompany !== 'None' && (
                <div className="form-field full">
                  <label className="form-label" htmlFor="edit-card-cert">
                    Certification #
                  </label>
                  <input
                    id="edit-card-cert"
                    className="field-input font-mono"
                    placeholder="e.g., 74910283"
                    value={certNumber}
                    onChange={(e) => setCertNumber(e.target.value)}
                  />
                </div>
              )}

              <div className="form-field">
                <label className="form-label" htmlFor="edit-card-purchase">
                  Purchase Price ({currencySymbol})
                </label>
                <input
                  id="edit-card-purchase"
                  type="number"
                  step="0.01"
                  min="0"
                  className="field-input font-mono"
                  placeholder="0.00"
                  value={purchasePrice}
                  onChange={(e) => setPurchasePrice(e.target.value)}
                />
              </div>

              <div className="form-field">
                <label className="form-label" htmlFor="edit-card-market">
                  Market Value ({currencySymbol})
                </label>
                <input
                  id="edit-card-market"
                  type="number"
                  step="0.01"
                  min="0"
                  className="field-input font-mono"
                  placeholder="0.00"
                  value={marketPrice}
                  onChange={(e) => setMarketPrice(e.target.value)}
                />
              </div>

              <div className="form-field full">
                <label className="form-label" htmlFor="edit-card-binder">
                  Binder &amp; Pocket Placement
                </label>
                <div style={{ display: 'flex', gap: '0.45rem', flexWrap: 'wrap' }}>
                  <select
                    id="edit-card-binder"
                    className="field-select"
                    style={{ flex: '1 1 180px' }}
                    value={binderId}
                    onChange={(e) => setBinderId(e.target.value)}
                  >
                    <option value="">Unslotted (Vault only)</option>
                    {binders.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.name} ({b.gridLayout.replace('x', '×')})
                      </option>
                    ))}
                  </select>
                  {binderId && (
                    <>
                      <input
                        type="number"
                        min={1}
                        max={99}
                        className="field-input font-mono"
                        style={{ width: '92px' }}
                        value={pageIndex + 1}
                        onChange={(e) =>
                          setPageIndex(Math.max(0, Number.parseInt(e.target.value || '1', 10) - 1))
                        }
                        aria-label="Sheet number"
                        title="Sheet number"
                      />
                      <input
                        type="number"
                        min={1}
                        max={maxSlots}
                        className="field-input font-mono"
                        style={{ width: '92px' }}
                        value={slotIndex + 1}
                        onChange={(e) =>
                          setSlotIndex(
                            Math.max(
                              0,
                              Math.min(maxSlots - 1, Number.parseInt(e.target.value || '1', 10) - 1)
                            )
                          )
                        }
                        aria-label="Pocket number"
                        title="Pocket number"
                      />
                    </>
                  )}
                </div>
              </div>

              <div className="form-field full">
                <span className="form-label">Collector Tags</span>
                <div className="chip-row">
                  {PRESET_TAGS.map((tag) => (
                    <button
                      key={tag}
                      type="button"
                      className="chip-btn"
                      aria-pressed={tags.includes(tag)}
                      onClick={() => toggleTag(tag)}
                    >
                      {tag}
                    </button>
                  ))}
                </div>
              </div>

              <div className="form-field full">
                <label className="form-label" htmlFor="edit-card-notes">
                  Archivist Notes
                </label>
                <textarea
                  id="edit-card-notes"
                  className="field-textarea"
                  rows={2}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Print lines, swirl placement, trade origin, sleeve type..."
                />
              </div>
            </div>
          </div>
        </div>

        <div className="dialog-foot" style={{ justifyContent: 'space-between' }}>
          <div>
            {!confirmDelete ? (
              <button
                type="button"
                className="btn btn-danger"
                onClick={() => setConfirmDelete(true)}
              >
                <Trash2 size={15} />
                <span>Delete Card</span>
              </button>
            ) : (
              <div style={{ display: 'flex', gap: '0.45rem', alignItems: 'center' }}>
                <button
                  type="button"
                  id="confirm-delete-card-btn"
                  className="btn btn-danger"
                  onClick={() => {
                    onDelete(card.id);
                    onClose();
                  }}
                >
                  Confirm Permanent Delete
                </button>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={() => setConfirmDelete(false)}
                >
                  Keep
                </button>
              </div>
            )}
          </div>

          <div style={{ display: 'flex', gap: '0.55rem' }}>
            <button type="button" className="btn btn-ghost" onClick={onClose}>
              Cancel
            </button>
            <button type="submit" id="save-card-detail-btn" className="btn btn-primary">
              Save Changes
            </button>
          </div>
        </div>
      </form>
    </dialog>
  );
}
