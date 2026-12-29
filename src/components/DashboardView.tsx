import { useMemo, useState } from 'react';
import {
  FileSpreadsheet,
  FileText,
  Layers,
  Upload,
} from 'lucide-react';
import {
  GAME_LABELS,
  getCardDisplayImage,
  type BinderRecord,
  type CardRecord,
  type TcgGame,
} from '../types/tcg';

type FieldDimension = 'finish' | 'rarity' | 'condition' | 'grading' | 'game' | 'tags';

interface DashboardViewProps {
  cards: CardRecord[];
  binders: BinderRecord[];
  currencySymbol: string;
  onSelectCard: (card: CardRecord) => void;
  onQuickExportXlsx: (scopedCards: CardRecord[]) => void;
  onQuickCopyNotes: (scopedCards: CardRecord[]) => void;
  onOpenDataTransfer: (initialTab: 'export' | 'import') => void;
}

interface SetGroup {
  key: string;
  game: TcgGame;
  setCode: string;
  setName: string;
  cards: CardRecord[];
  uniqueCount: number;
  totalCopies: number;
  gradedCount: number;
  marketValue: number;
  costBasis: number;
  topFinishes: string[];
}

interface FieldBucket {
  label: string;
  cardCount: number;
  copyCount: number;
  marketValue: number;
}

export function DashboardView({
  cards,
  binders,
  currencySymbol,
  onSelectCard,
  onQuickExportXlsx,
  onQuickCopyNotes,
  onOpenDataTransfer,
}: DashboardViewProps) {
  const [gameFilter, setGameFilter] = useState<TcgGame | 'all'>('all');
  const [selectedSetKey, setSelectedSetKey] = useState<string | null>(null);
  const [fieldDim, setFieldDim] = useState<FieldDimension>('finish');
  const [selectedFieldVal, setSelectedFieldVal] = useState<string | null>(null);
  const [setSort, setSetSort] = useState<'value' | 'count' | 'code'>('value');
  const [showExtendedCols, setShowExtendedCols] = useState(true);

  const binderNameMap = useMemo(() => new Map(binders.map((b) => [b.id, b.name])), [binders]);

  const gameScopedCards = useMemo(
    () => (gameFilter === 'all' ? cards : cards.filter((c) => c.game === gameFilter)),
    [cards, gameFilter]
  );

  // 1. Card Sets aggregation
  const setGroups = useMemo<SetGroup[]>(() => {
    const map = new Map<string, SetGroup>();
    for (const card of gameScopedCards) {
      const code = (card.setCode || 'UNSET').toUpperCase();
      const setName = card.setName || 'Unsorted Set';
      const key = `${card.game}:${code}:${setName.toLowerCase()}`;
      const g = map.get(key) ?? {
        key,
        game: card.game,
        setCode: code,
        setName,
        cards: [],
        uniqueCount: 0,
        totalCopies: 0,
        gradedCount: 0,
        marketValue: 0,
        costBasis: 0,
        topFinishes: [],
      };
      const qty = Math.max(1, card.quantity);
      g.cards.push(card);
      g.uniqueCount += 1;
      g.totalCopies += qty;
      if (card.grading.company !== 'None') g.gradedCount += 1;
      g.marketValue += (card.marketPrice ?? 0) * qty;
      g.costBasis += (card.purchasePrice ?? 0) * qty;
      map.set(key, g);
    }

    const list = Array.from(map.values()).map((g) => {
      const finishCounts = new Map<string, number>();
      for (const c of g.cards) {
        if (c.finish !== 'Normal') {
          finishCounts.set(c.finish, (finishCounts.get(c.finish) ?? 0) + 1);
        }
      }
      g.topFinishes = Array.from(finishCounts.entries())
        .sort((a, b) => b[1] - a[1])
        .slice(0, 3)
        .map(([f, count]) => `${count} ${f}`);
      return g;
    });

    return list.sort((a, b) => {
      if (setSort === 'count') return b.totalCopies - a.totalCopies;
      if (setSort === 'code') return a.setCode.localeCompare(b.setCode);
      return b.marketValue - a.marketValue;
    });
  }, [gameScopedCards, setSort]);

  // 2. Card Fields distribution aggregation
  const fieldBuckets = useMemo<FieldBucket[]>(() => {
    const map = new Map<string, FieldBucket>();
    const add = (label: string, card: CardRecord) => {
      const qty = Math.max(1, card.quantity);
      const bucket = map.get(label) ?? {
        label,
        cardCount: 0,
        copyCount: 0,
        marketValue: 0,
      };
      bucket.cardCount += 1;
      bucket.copyCount += qty;
      bucket.marketValue += (card.marketPrice ?? 0) * qty;
      map.set(label, bucket);
    };

    for (const c of gameScopedCards) {
      if (fieldDim === 'finish') add(c.finish, c);
      else if (fieldDim === 'rarity') add(c.rarity || 'Unspecified', c);
      else if (fieldDim === 'condition') add(c.condition, c);
      else if (fieldDim === 'game') add(GAME_LABELS[c.game], c);
      else if (fieldDim === 'grading') {
        add(
          c.grading.company !== 'None'
            ? `${c.grading.company}${c.grading.grade ? ` ${c.grading.grade}` : ''}`
            : 'Raw / Ungraded',
          c
        );
      } else if (fieldDim === 'tags') {
        if (c.tags.length === 0) add('Untagged', c);
        else c.tags.forEach((t) => add(t, c));
      }
    }

    return Array.from(map.values()).sort((a, b) => b.cardCount - a.cardCount || b.marketValue - a.marketValue);
  }, [gameScopedCards, fieldDim]);

  // 3. Matrix filtered cards (respects clicked Set and clicked Field value)
  const matrixCards = useMemo(() => {
    return gameScopedCards.filter((c) => {
      if (selectedSetKey) {
        const code = (c.setCode || 'UNSET').toUpperCase();
        const key = `${c.game}:${code}:${(c.setName || 'Unsorted Set').toLowerCase()}`;
        if (key !== selectedSetKey) return false;
      }
      if (selectedFieldVal) {
        if (fieldDim === 'finish' && c.finish !== selectedFieldVal) return false;
        if (fieldDim === 'rarity' && (c.rarity || 'Unspecified') !== selectedFieldVal) return false;
        if (fieldDim === 'condition' && c.condition !== selectedFieldVal) return false;
        if (fieldDim === 'game' && GAME_LABELS[c.game] !== selectedFieldVal) return false;
        if (fieldDim === 'grading') {
          const gLabel =
            c.grading.company !== 'None'
              ? `${c.grading.company}${c.grading.grade ? ` ${c.grading.grade}` : ''}`
              : 'Raw / Ungraded';
          if (gLabel !== selectedFieldVal) return false;
        }
        if (fieldDim === 'tags') {
          if (selectedFieldVal === 'Untagged' && c.tags.length > 0) return false;
          if (selectedFieldVal !== 'Untagged' && !c.tags.includes(selectedFieldVal)) return false;
        }
      }
      return true;
    });
  }, [gameScopedCards, selectedSetKey, selectedFieldVal, fieldDim]);

  const totalCopies = gameScopedCards.reduce((s, c) => s + Math.max(1, c.quantity), 0);
  const totalMarket = gameScopedCards.reduce(
    (s, c) => s + (c.marketPrice ?? 0) * Math.max(1, c.quantity),
    0
  );
  const totalCost = gameScopedCards.reduce(
    (s, c) => s + (c.purchasePrice ?? 0) * Math.max(1, c.quantity),
    0
  );
  const netGain = totalMarket - totalCost;
  const gradedCount = gameScopedCards.filter((c) => c.grading.company !== 'None').length;
  const maxBucketCount = Math.max(1, ...fieldBuckets.map((b) => b.cardCount));

  // Metadata completeness metrics across card fields
  const fieldCompleteness = useMemo(() => {
    const total = Math.max(1, gameScopedCards.length);
    return [
      { label: 'Set & Card #', filled: gameScopedCards.filter((c) => c.setName && c.cardNumber).length, total },
      { label: 'Market Value', filled: gameScopedCards.filter((c) => c.marketPrice !== null).length, total },
      { label: 'Purchase Cost', filled: gameScopedCards.filter((c) => c.purchasePrice !== null).length, total },
      { label: 'Slotted in Binder', filled: gameScopedCards.filter((c) => c.binderId !== null).length, total },
      { label: 'Archivist Notes', filled: gameScopedCards.filter((c) => c.notes.trim().length > 0).length, total },
    ];
  }, [gameScopedCards]);

  return (
    <section aria-labelledby="dashboard-heading" className="dashboard-root">
      <div className="section-bar">
        <div>
          <h1 id="dashboard-heading">Card Dashboard — Sets &amp; Fields</h1>
          <p className="section-subtitle">
            Inspect your collection by Card Set and Card Field attributes, or export/import Excel spreadsheets and Notes.
          </p>
        </div>

        <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', alignItems: 'center' }}>
          <select
            id="dashboard-game-filter"
            className="field-select compact"
            value={gameFilter}
            onChange={(e) => {
              setGameFilter(e.target.value as TcgGame | 'all');
              setSelectedSetKey(null);
              setSelectedFieldVal(null);
            }}
            aria-label="Filter dashboard by game"
          >
            <option value="all">All Games ({cards.length})</option>
            <option value="onepiece">One Piece Card Game</option>
            <option value="pokemon">Pokémon TCG</option>
            <option value="mtg">Magic: The Gathering</option>
            <option value="yugioh">Yu-Gi-Oh!</option>
            <option value="custom">Custom / Archive</option>
          </select>

          <button
            type="button"
            id="dash-export-xlsx-btn"
            className="btn"
            onClick={() => onQuickExportXlsx(matrixCards)}
            title="Download filtered cards as a multi-sheet Excel (.xlsx) workbook"
          >
            <FileSpreadsheet size={15} />
            <span>Export Excel</span>
          </button>

          <button
            type="button"
            id="dash-copy-notes-btn"
            className="btn"
            onClick={() => onQuickCopyNotes(matrixCards)}
            title="Copy structured card notes to clipboard"
          >
            <FileText size={15} />
            <span>Copy Notes</span>
          </button>

          <button
            type="button"
            id="dash-import-data-btn"
            className="btn btn-primary"
            onClick={() => onOpenDataTransfer('import')}
          >
            <Upload size={15} />
            <span>Import / Export Hub</span>
          </button>
        </div>
      </div>

      {/* KPI Archival Ribbon */}
      <div className="ledger-ribbon" aria-label="Dashboard summary metrics">
        <div className="ledger-stat">
          <span className="ledger-label">Card Sets</span>
          <span className="ledger-value">{setGroups.length}</span>
        </div>
        <div className="ledger-stat">
          <span className="ledger-label">Unique Cards</span>
          <span className="ledger-value">
            {gameScopedCards.length}{' '}
            <span style={{ fontSize: '0.78rem', opacity: 0.72 }}>({totalCopies} copies)</span>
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

      {/* Two-Column Dashboard Panels: Card Sets + Card Fields */}
      <div className="dashboard-split">
        {/* Card Sets Panel */}
        <div className="dashboard-panel">
          <div className="dashboard-panel-head">
            <div>
              <h2>Card Sets ({setGroups.length})</h2>
              <p className="dashboard-panel-sub">Click a set to filter the Card Fields matrix below.</p>
            </div>
            <div style={{ display: 'flex', gap: '0.4rem', alignItems: 'center' }}>
              {selectedSetKey && (
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={() => setSelectedSetKey(null)}
                >
                  Clear Set
                </button>
              )}
              <select
                className="field-select compact"
                style={{ minWidth: '118px', padding: '0.32rem 0.55rem', fontSize: '0.78rem' }}
                value={setSort}
                onChange={(e) => setSetSort(e.target.value as 'value' | 'count' | 'code')}
                aria-label="Sort card sets"
              >
                <option value="value">Sort: Value</option>
                <option value="count">Sort: Cards</option>
                <option value="code">Sort: Set Code</option>
              </select>
            </div>
          </div>

          {setGroups.length === 0 ? (
            <div className="dashboard-empty">No card sets match this game filter yet.</div>
          ) : (
            <div className="set-cards-grid">
              {setGroups.map((group) => {
                const sharePct = totalMarket > 0 ? Math.round((group.marketValue / totalMarket) * 100) : 0;
                const isSelected = selectedSetKey === group.key;
                const sampleThumb = group.cards.map(getCardDisplayImage).find(Boolean);

                return (
                  <button
                    key={group.key}
                    type="button"
                    className={`set-summary-card ${isSelected ? 'active' : ''}`}
                    onClick={() => setSelectedSetKey(isSelected ? null : group.key)}
                  >
                    <div className="set-summary-top">
                      {sampleThumb && <img src={sampleThumb} alt="" className="set-summary-thumb" />}
                      <div style={{ minWidth: 0, flex: 1 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', flexWrap: 'wrap' }}>
                          <span className="badge badge-brass font-mono">{group.setCode}</span>
                          <span style={{ fontSize: '0.7rem', color: 'var(--ink-muted)' }}>
                            {GAME_LABELS[group.game]}
                          </span>
                        </div>
                        <div className="set-summary-title">{group.setName}</div>
                        <div className="set-summary-stats font-mono">
                          <span>
                            {group.uniqueCount} titles ({group.totalCopies} qty)
                          </span>
                          <strong style={{ color: 'var(--brass)' }}>
                            {currencySymbol}
                            {group.marketValue.toLocaleString('en-US', { maximumFractionDigits: 0 })}
                          </strong>
                        </div>
                      </div>
                    </div>

                    <div className="progress-track" aria-hidden="true">
                      <div
                        className="progress-fill"
                        style={{ width: `${Math.max(4, sharePct)}%` }}
                      />
                    </div>

                    <div className="set-summary-foot">
                      <span>
                        {group.topFinishes.length > 0
                          ? group.topFinishes.join(' · ')
                          : 'Standard prints'}
                      </span>
                      <span className="font-mono">
                        {group.gradedCount > 0 ? `${group.gradedCount} slab${group.gradedCount > 1 ? 's' : ''} • ` : ''}
                        {sharePct}% share
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Card Fields Breakdown Panel */}
        <div className="dashboard-panel">
          <div className="dashboard-panel-head">
            <div>
              <h2>Card Fields Analytics</h2>
              <p className="dashboard-panel-sub">Explore distribution across any card attribute.</p>
            </div>
            {selectedFieldVal && (
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => setSelectedFieldVal(null)}
              >
                Clear Filter
              </button>
            )}
          </div>

          <div className="chip-row" role="tablist" aria-label="Card field dimension" style={{ marginBottom: '0.9rem' }}>
            {(
              [
                { id: 'finish', label: 'Finish / Variant' },
                { id: 'rarity', label: 'Rarity' },
                { id: 'condition', label: 'Condition' },
                { id: 'grading', label: 'Grading Slab' },
                { id: 'game', label: 'Game' },
                { id: 'tags', label: 'Tags' },
              ] as Array<{ id: FieldDimension; label: string }>
            ).map((dim) => (
              <button
                key={dim.id}
                type="button"
                role="tab"
                className="chip-btn"
                aria-pressed={fieldDim === dim.id}
                onClick={() => {
                  setFieldDim(dim.id);
                  setSelectedFieldVal(null);
                }}
              >
                {dim.label}
              </button>
            ))}
          </div>

          <div className="field-bars-list">
            {fieldBuckets.map((bucket) => {
              const widthPct = Math.max(6, Math.round((bucket.cardCount / maxBucketCount) * 100));
              const isSelected = selectedFieldVal === bucket.label;
              return (
                <button
                  key={bucket.label}
                  type="button"
                  className={`field-bar-row ${isSelected ? 'active' : ''}`}
                  onClick={() => setSelectedFieldVal(isSelected ? null : bucket.label)}
                >
                  <div className="field-bar-header">
                    <span className="field-bar-name">{bucket.label}</span>
                    <span className="field-bar-meta font-mono">
                      {bucket.cardCount} ({bucket.copyCount} qty) • {currencySymbol}
                      {bucket.marketValue.toLocaleString('en-US', { maximumFractionDigits: 0 })}
                    </span>
                  </div>
                  <div className="progress-track">
                    <div className="progress-fill" style={{ width: `${widthPct}%` }} />
                  </div>
                </button>
              );
            })}
          </div>

          <div className="completeness-box">
            <div className="form-label" style={{ marginBottom: '0.5rem' }}>
              Field Completeness Audit
            </div>
            <div className="completeness-grid">
              {fieldCompleteness.map((item) => {
                const pct = Math.round((item.filled / item.total) * 100);
                return (
                  <div key={item.label} className="completeness-item">
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.76rem' }}>
                      <span>{item.label}</span>
                      <span className="font-mono" style={{ color: 'var(--brass)' }}>
                        {pct}%
                      </span>
                    </div>
                    <div className="progress-track">
                      <div className="progress-fill" style={{ width: `${pct}%` }} />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      {/* Complete Card Fields Spreadsheet Matrix */}
      <div className="dashboard-panel" style={{ marginTop: '1.35rem' }}>
        <div className="dashboard-panel-head">
          <div>
            <h2>
              <Layers size={17} style={{ verticalAlign: -3, marginRight: 6 }} />
              All Card Fields Matrix ({matrixCards.length} cards)
            </h2>
            <p className="dashboard-panel-sub">
              Every card detail in spreadsheet view. Click any row to inspect or edit, or export this table to Excel / Notes.
            </p>
          </div>
          <div style={{ display: 'flex', gap: '0.45rem', flexWrap: 'wrap', alignItems: 'center' }}>
            <button
              type="button"
              className="chip-btn"
              aria-pressed={showExtendedCols}
              onClick={() => setShowExtendedCols((v) => !v)}
            >
              {showExtendedCols ? 'All 14 Fields' : 'Compact Fields'}
            </button>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => onQuickExportXlsx(matrixCards)}
            >
              <FileSpreadsheet size={14} />
              <span>.xlsx</span>
            </button>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => onQuickCopyNotes(matrixCards)}
            >
              <FileText size={14} />
              <span>Copy Notes</span>
            </button>
          </div>
        </div>

        <div className="matrix-table-wrap">
          <table className="folio-table">
            <thead>
              <tr>
                <th>Card Name</th>
                <th>Game</th>
                <th>Set Code</th>
                <th>Set Name</th>
                <th>Card #</th>
                <th>Rarity</th>
                <th>Finish</th>
                <th>Cond</th>
                <th>Grade</th>
                <th>Qty</th>
                <th>Market</th>
                {showExtendedCols && (
                  <>
                    <th>Cost</th>
                    <th>Binder</th>
                    <th>Tags &amp; Notes</th>
                  </>
                )}
              </tr>
            </thead>
            <tbody>
              {matrixCards.map((c) => {
                const gradeStr =
                  c.grading.company !== 'None'
                    ? `${c.grading.company} ${c.grading.grade}`
                    : 'Raw';
                const binderName = c.binderId ? binderNameMap.get(c.binderId) || 'Binder' : 'Vault';
                return (
                  <tr
                    key={c.id}
                    onClick={() => onSelectCard(c)}
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        onSelectCard(c);
                      }
                    }}
                  >
                    <td style={{ fontWeight: 700 }}>{c.name}</td>
                    <td>{GAME_LABELS[c.game]}</td>
                    <td className="font-mono">{c.setCode || '—'}</td>
                    <td>{c.setName || '—'}</td>
                    <td className="font-mono">{c.cardNumber || '—'}</td>
                    <td>{c.rarity || '—'}</td>
                    <td>
                      <span className="badge">{c.finish}</span>
                    </td>
                    <td className="font-mono">{c.condition}</td>
                    <td className="font-mono">{gradeStr}</td>
                    <td className="font-mono">×{c.quantity}</td>
                    <td className="font-mono" style={{ color: 'var(--brass)', fontWeight: 600 }}>
                      {c.marketPrice !== null
                        ? `${currencySymbol}${(c.marketPrice * c.quantity).toLocaleString('en-US', {
                            minimumFractionDigits: 2,
                            maximumFractionDigits: 2,
                          })}`
                        : '—'}
                    </td>
                    {showExtendedCols && (
                      <>
                        <td className="font-mono">
                          {c.purchasePrice !== null
                            ? `${currencySymbol}${(c.purchasePrice * c.quantity).toFixed(2)}`
                            : '—'}
                        </td>
                        <td>{binderName}</td>
                        <td style={{ maxWidth: '220px', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                          {c.tags.length > 0 ? `[${c.tags.join(', ')}] ` : ''}
                          {c.notes || '—'}
                        </td>
                      </>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  );
}
