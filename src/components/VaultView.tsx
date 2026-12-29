import { useMemo, useState } from 'react';
import { BookOpen, Plus, Search } from 'lucide-react';
import { searchMultiTcgCatalog } from '../services/tcgCatalog';
import {
  CARD_CONDITIONS,
  CARD_FINISHES,
  GAME_LABELS,
  PRESET_TAGS,
  type BinderRecord,
  type CardCondition,
  type CardFinish,
  type CardRecord,
  type CatalogMatch,
  type TcgGame,
} from '../types/tcg';
import { CardTile } from './CardTile';

interface VaultViewProps {
  cards: CardRecord[];
  binders: BinderRecord[];
  currencySymbol: string;
  onSelectCard: (card: CardRecord) => void;
  onSlotCardIntoBinder: (cardId: string, binderId: string) => void;
  onAddManualCard: (
    card: Omit<CardRecord, 'id' | 'createdAt' | 'updatedAt' | 'binderId' | 'pageIndex' | 'slotIndex'>,
    binderId: string | null
  ) => void;
}

export function VaultView({
  cards,
  binders,
  currencySymbol,
  onSelectCard,
  onSlotCardIntoBinder,
  onAddManualCard,
}: VaultViewProps) {
  const [query, setQuery] = useState('');
  const [gameFilter, setGameFilter] = useState<TcgGame | 'all'>('all');
  const [binderFilter, setBinderFilter] = useState<string>('all');
  const [finishFilter, setFinishFilter] = useState<CardFinish | 'all'>('all');
  const [conditionFilter, setConditionFilter] = useState<CardCondition | 'all'>('all');
  const [tagFilter, setTagFilter] = useState<string>('all');
  const [gradedOnly, setGradedOnly] = useState(false);
  const [sortBy, setSortBy] = useState<'value' | 'name' | 'recent' | 'set'>('value');

  // Quick Catalog / Manual Add Drawer
  const [showAddPanel, setShowAddPanel] = useState(false);
  const [catalogQuery, setCatalogQuery] = useState('');
  const [catalogGame, setCatalogGame] = useState<TcgGame | 'all'>('all');
  const [catalogResults, setCatalogResults] = useState<CatalogMatch[]>([]);
  const [searchingCatalog, setSearchingCatalog] = useState(false);
  const [customName, setCustomName] = useState('');
  const [customGame, setCustomGame] = useState<TcgGame>('custom');
  const [customSet, setCustomSet] = useState('');
  const [customNumber, setCustomNumber] = useState('');
  const [customPrice, setCustomPrice] = useState('');
  const [targetBinderId, setTargetBinderId] = useState(binders[0]?.id || '');

  const binderNameMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const b of binders) map.set(b.id, b.name);
    return map;
  }, [binders]);

  const filteredCards = useMemo(() => {
    const q = query.trim().toLowerCase();
    return cards
      .filter((c) => {
        if (gameFilter !== 'all' && c.game !== gameFilter) return false;
        if (binderFilter === 'unslotted' && c.binderId !== null) return false;
        if (binderFilter !== 'all' && binderFilter !== 'unslotted' && c.binderId !== binderFilter) {
          return false;
        }
        if (finishFilter !== 'all' && c.finish !== finishFilter) return false;
        if (conditionFilter !== 'all' && c.condition !== conditionFilter) return false;
        if (tagFilter !== 'all' && !c.tags.includes(tagFilter)) return false;
        if (gradedOnly && c.grading.company === 'None') return false;
        if (q) {
          const hay = `${c.name} ${c.setName} ${c.setCode} ${c.cardNumber} ${c.notes} ${c.tags.join(' ')}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => {
        if (sortBy === 'value') {
          return (b.marketPrice ?? 0) * b.quantity - (a.marketPrice ?? 0) * a.quantity;
        }
        if (sortBy === 'name') return a.name.localeCompare(b.name);
        if (sortBy === 'set') return `${a.setName}${a.cardNumber}`.localeCompare(`${b.setName}${b.cardNumber}`);
        return b.createdAt.localeCompare(a.createdAt);
      });
  }, [cards, query, gameFilter, binderFilter, finishFilter, conditionFilter, tagFilter, gradedOnly, sortBy]);

  const totalMarket = filteredCards.reduce(
    (s, c) => s + (c.marketPrice ?? 0) * Math.max(1, c.quantity),
    0
  );
  const totalCopies = filteredCards.reduce((s, c) => s + Math.max(1, c.quantity), 0);

  const runCatalogLookup = async () => {
    if (!catalogQuery.trim()) return;
    setSearchingCatalog(true);
    try {
      const res = await searchMultiTcgCatalog(catalogQuery.trim(), catalogGame);
      setCatalogResults(res);
    } finally {
      setSearchingCatalog(false);
    }
  };

  const handleAddFromCatalog = (m: CatalogMatch) => {
    onAddManualCard(
      {
        name: m.name,
        game: m.game,
        setName: m.setName,
        setCode: m.setCode,
        cardNumber: m.cardNumber,
        rarity: m.rarity,
        finish: 'Normal',
        condition: 'NM',
        grading: { company: 'None', grade: '' },
        quantity: 1,
        purchasePrice: null,
        marketPrice: m.marketPrice,
        tags: [],
        notes: '',
        officialImageUrl: m.officialImageUrl,
        preferredImage: 'official',
      },
      targetBinderId || null
    );
  };

  const handleAddCustomSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!customName.trim()) return;
    const price = customPrice.trim() ? Number.parseFloat(customPrice) : null;
    onAddManualCard(
      {
        name: customName.trim(),
        game: customGame,
        setName: customSet.trim() || 'Custom Entry',
        setCode: customGame.toUpperCase().slice(0, 4),
        cardNumber: customNumber.trim(),
        rarity: 'Custom',
        finish: 'Normal',
        condition: 'NM',
        grading: { company: 'None', grade: '' },
        quantity: 1,
        purchasePrice: null,
        marketPrice: price !== null && Number.isFinite(price) ? price : null,
        tags: [],
        notes: '',
        preferredImage: 'official',
      },
      targetBinderId || null
    );
    setCustomName('');
    setCustomSet('');
    setCustomNumber('');
    setCustomPrice('');
    setShowAddPanel(false);
  };

  return (
    <section aria-labelledby="vault-heading">
      <div className="section-bar">
        <div>
          <h1 id="vault-heading">Archival Card Vault</h1>
          <p className="section-subtitle">
            Search, filter, value, and slot every card across your collection.
          </p>
        </div>
        <button
          type="button"
          id="toggle-manual-add-btn"
          className="btn btn-primary"
          onClick={() => setShowAddPanel((v) => !v)}
        >
          <Plus size={16} />
          <span>{showAddPanel ? 'Hide Quick Add' : 'Search Catalog / Add Card'}</span>
        </button>
      </div>

      {showAddPanel && (
        <div
          style={{
            marginBottom: '1.5rem',
            padding: '1.15rem',
            borderRadius: 'var(--radius-lg)',
            background: 'var(--bg-surface)',
            border: '1px solid var(--brass)',
            display: 'flex',
            flexDirection: 'column',
            gap: '1rem',
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.6rem' }}>
            <strong style={{ fontFamily: 'var(--font-display)', fontSize: '1.08rem' }}>
              Live Multi-TCG Catalog Lookup (Scryfall • Pokémon TCGdex • YGOPRODeck)
            </strong>
            <select
              className="field-select compact"
              value={targetBinderId}
              onChange={(e) => setTargetBinderId(e.target.value)}
              aria-label="Target binder for newly added cards"
            >
              <option value="">Add to Vault (unslotted)</option>
              {binders.map((b) => (
                <option key={b.id} value={b.id}>
                  Auto-slot into: {b.name}
                </option>
              ))}
            </select>
          </div>

          <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
            <input
              id="catalog-search-input"
              className="field-input"
              style={{ flex: '1 1 240px' }}
              placeholder="Search live TCG catalogs (e.g., Sol Ring, Umbreon, Dark Magician)…"
              value={catalogQuery}
              onChange={(e) => setCatalogQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  void runCatalogLookup();
                }
              }}
            />
            <select
              className="field-select compact"
              value={catalogGame}
              onChange={(e) => setCatalogGame(e.target.value as TcgGame | 'all')}
            >
              <option value="all">All Games</option>
              <option value="onepiece">One Piece Card Game</option>
              <option value="pokemon">Pokémon TCG</option>
              <option value="mtg">Magic: The Gathering</option>
              <option value="yugioh">Yu-Gi-Oh!</option>
            </select>
            <button
              type="button"
              id="catalog-search-submit"
              className="btn btn-primary"
              disabled={searchingCatalog}
              onClick={() => void runCatalogLookup()}
            >
              {searchingCatalog ? 'Searching…' : 'Search Catalog'}
            </button>
          </div>

          {catalogResults.length > 0 && (
            <div className="match-strip">
              {catalogResults.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  className="match-option"
                  style={{ flex: '0 0 215px' }}
                  onClick={() => handleAddFromCatalog(m)}
                >
                  {m.officialImageUrl && <img src={m.officialImageUrl} alt="" />}
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontWeight: 700, fontSize: '0.78rem', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {m.name}
                    </div>
                    <div style={{ fontSize: '0.68rem', color: 'var(--ink-muted)' }}>
                      {m.setCode} {m.cardNumber} • {m.source}
                    </div>
                    <div style={{ fontSize: '0.7rem', color: 'var(--brass)', fontWeight: 600 }}>
                      + Add {m.marketPrice !== null ? `(${currencySymbol}${m.marketPrice.toFixed(2)})` : ''}
                    </div>
                  </div>
                </button>
              ))}
            </div>
          )}

          <form
            onSubmit={handleAddCustomSubmit}
            style={{
              paddingTop: '0.85rem',
              borderTop: '1px solid var(--border-subtle)',
              display: 'flex',
              gap: '0.5rem',
              flexWrap: 'wrap',
              alignItems: 'center',
            }}
          >
            <span className="form-label" style={{ width: '100%' }}>
              Or enter a Custom / Promo Card directly
            </span>
            <input
              id="custom-card-name-input"
              className="field-input"
              style={{ flex: '1 1 180px' }}
              placeholder="Card Name *"
              value={customName}
              onChange={(e) => setCustomName(e.target.value)}
              required
            />
            <select
              className="field-select compact"
              value={customGame}
              onChange={(e) => setCustomGame(e.target.value as TcgGame)}
            >
              <option value="onepiece">One Piece</option>
              <option value="custom">Custom</option>
              <option value="pokemon">Pokémon</option>
              <option value="mtg">MTG</option>
              <option value="yugioh">Yu-Gi-Oh!</option>
            </select>
            <input
              className="field-input"
              style={{ width: '140px' }}
              placeholder="Set Name"
              value={customSet}
              onChange={(e) => setCustomSet(e.target.value)}
            />
            <input
              className="field-input font-mono"
              style={{ width: '100px' }}
              placeholder="#001"
              value={customNumber}
              onChange={(e) => setCustomNumber(e.target.value)}
            />
            <input
              type="number"
              step="0.01"
              className="field-input font-mono"
              style={{ width: '105px' }}
              placeholder={`${currencySymbol} Value`}
              value={customPrice}
              onChange={(e) => setCustomPrice(e.target.value)}
            />
            <button type="submit" id="add-custom-card-btn" className="btn">
              Add Entry
            </button>
          </form>
        </div>
      )}

      <div className="vault-controls">
        <div className="search-input-wrap">
          <Search size={16} />
          <input
            id="vault-search-input"
            type="search"
            className="field-input"
            placeholder="Search by card name, set, collector #, tag, or notes…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>

        <select
          id="vault-game-filter"
          className="field-select compact"
          value={gameFilter}
          onChange={(e) => setGameFilter(e.target.value as TcgGame | 'all')}
          aria-label="Filter by game"
        >
          <option value="all">All Games</option>
          <option value="onepiece">One Piece Card Game</option>
          <option value="pokemon">Pokémon TCG</option>
          <option value="mtg">Magic: The Gathering</option>
          <option value="yugioh">Yu-Gi-Oh!</option>
          <option value="custom">Custom</option>
        </select>

        <select
          className="field-select compact"
          value={binderFilter}
          onChange={(e) => setBinderFilter(e.target.value)}
          aria-label="Filter by binder"
        >
          <option value="all">All Locations</option>
          <option value="unslotted">Unslotted Only</option>
          {binders.map((b) => (
            <option key={b.id} value={b.id}>
              {b.name}
            </option>
          ))}
        </select>

        <select
          className="field-select compact"
          value={finishFilter}
          onChange={(e) => setFinishFilter(e.target.value as CardFinish | 'all')}
          aria-label="Filter by finish"
        >
          <option value="all">All Finishes</option>
          {CARD_FINISHES.map((f) => (
            <option key={f} value={f}>
              {f}
            </option>
          ))}
        </select>

        <select
          className="field-select compact"
          value={conditionFilter}
          onChange={(e) => setConditionFilter(e.target.value as CardCondition | 'all')}
          aria-label="Filter by condition"
        >
          <option value="all">All Conditions</option>
          {CARD_CONDITIONS.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>

        <select
          className="field-select compact"
          value={tagFilter}
          onChange={(e) => setTagFilter(e.target.value)}
          aria-label="Filter by tag"
        >
          <option value="all">All Tags</option>
          {PRESET_TAGS.map((t) => (
            <option key={t} value={t}>
              {t}
            </option>
          ))}
        </select>

        <button
          type="button"
          className="chip-btn"
          aria-pressed={gradedOnly}
          onClick={() => setGradedOnly((v) => !v)}
        >
          Graded Slabs Only
        </button>

        <select
          className="field-select compact"
          value={sortBy}
          onChange={(e) => setSortBy(e.target.value as 'value' | 'name' | 'recent' | 'set')}
          aria-label="Sort cards"
        >
          <option value="value">Sort: Highest Value</option>
          <option value="recent">Sort: Recently Added</option>
          <option value="name">Sort: A → Z</option>
          <option value="set">Sort: Set &amp; Number</option>
        </select>
      </div>

      <div
        style={{
          marginBottom: '1rem',
          fontSize: '0.84rem',
          color: 'var(--ink-secondary)',
          fontFamily: 'var(--font-mono)',
        }}
      >
        Showing <strong>{filteredCards.length}</strong> unique cards ({totalCopies} copies) • Filtered value:{' '}
        <strong>
          {currencySymbol}
          {totalMarket.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
        </strong>
      </div>

      {filteredCards.length === 0 ? (
        <div
          style={{
            padding: '3rem 1.5rem',
            textAlign: 'center',
            borderRadius: 'var(--radius-lg)',
            border: '1px dashed var(--border-strong)',
            color: 'var(--ink-secondary)',
          }}
        >
          No cards match the current filters. Try clearing a filter or scanning a new card.
        </div>
      ) : (
        <div className="vault-grid">
          {filteredCards.map((card) => {
            const binderName = card.binderId ? binderNameMap.get(card.binderId) : null;
            return (
              <article key={card.id} className="vault-card-wrapper">
                <div className="vault-card-aspect">
                  <CardTile
                    card={card}
                    currencySymbol={currencySymbol}
                    onClick={() => onSelectCard(card)}
                  />
                </div>
                <div className="vault-card-info">
                  <div className="vault-card-title" title={card.name}>
                    {card.name}
                  </div>
                  <div className="vault-card-sub">
                    {GAME_LABELS[card.game]} • {card.setCode || card.setName} {card.cardNumber}
                  </div>
                  <div style={{ display: 'flex', gap: '0.3rem', flexWrap: 'wrap', marginTop: '0.15rem' }}>
                    <span className="badge">{card.finish}</span>
                    <span className="badge">
                      {card.grading.company !== 'None'
                        ? `${card.grading.company} ${card.grading.grade}`
                        : card.condition}
                    </span>
                    {binderName && (
                      <span
                        className="badge badge-brass"
                        title={`In ${binderName}`}
                        style={{ maxWidth: '150px' }}
                      >
                        <BookOpen size={11} style={{ flexShrink: 0 }} />
                        <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          {binderName}
                        </span>
                      </span>
                    )}
                  </div>
                  <div className="vault-card-bottom">
                    <span>Qty ×{card.quantity}</span>
                    <strong style={{ color: 'var(--brass)' }}>
                      {card.marketPrice !== null
                        ? `${currencySymbol}${(card.marketPrice * card.quantity).toLocaleString('en-US', {
                            minimumFractionDigits: 2,
                            maximumFractionDigits: 2,
                          })}`
                        : '—'}
                    </strong>
                  </div>
                  {!card.binderId && binders.length > 0 && (
                    <select
                      className="field-select"
                      style={{ marginTop: '0.3rem', padding: '0.32rem 0.5rem', fontSize: '0.76rem' }}
                      defaultValue=""
                      aria-label={`Assign ${card.name} to a binder`}
                      onChange={(e) => {
                        if (e.target.value) onSlotCardIntoBinder(card.id, e.target.value);
                      }}
                    >
                      <option value="">+ Slot into Binder…</option>
                      {binders.map((b) => (
                        <option key={b.id} value={b.id}>
                          {b.name}
                        </option>
                      ))}
                    </select>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
