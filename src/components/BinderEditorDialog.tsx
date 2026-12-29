import { useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';
import {
  GRID_CONFIG,
  type BinderCoverTexture,
  type BinderCoverTheme,
  type BinderRecord,
  type GridLayout,
  type TcgGame,
} from '../types/tcg';
import { generateId } from '../db/folioDb';
import { useNativeModalDialog } from '../utils/dialogHelper';

interface BinderEditorDialogProps {
  open: boolean;
  editingBinder: BinderRecord | null;
  defaultGridLayout: GridLayout;
  onClose: () => void;
  onSave: (binder: BinderRecord) => void;
}

const COVER_THEMES: Array<{ id: BinderCoverTheme; label: string; color: string }> = [
  { id: 'oxblood', label: 'Oxblood Leather', color: '#5e1f22' },
  { id: 'forest', label: 'Forest Buckram', color: '#1f4435' },
  { id: 'navy', label: 'Midnight Navy', color: '#1f334f' },
  { id: 'linen', label: 'Archival Linen', color: '#b8a68d' },
  { id: 'obsidian', label: 'Obsidian Velvet', color: '#262220' },
  { id: 'ochre', label: 'Brass Ochre', color: '#8f5d24' },
];

const COVER_TEXTURES: Array<{ id: BinderCoverTexture; label: string }> = [
  { id: 'leather', label: 'Stitched Leather' },
  { id: 'linen', label: 'Woven Linen' },
  { id: 'velvet', label: 'Soft Velvet' },
];

export function BinderEditorDialog({
  open,
  editingBinder,
  defaultGridLayout,
  onClose,
  onSave,
}: BinderEditorDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  useNativeModalDialog(dialogRef, open, onClose);

  const [name, setName] = useState('');
  const [subtitle, setSubtitle] = useState('');
  const [spineLabel, setSpineLabel] = useState('');
  const [gameFocus, setGameFocus] = useState<TcgGame | 'mixed'>('mixed');
  const [coverTheme, setCoverTheme] = useState<BinderCoverTheme>('oxblood');
  const [coverTexture, setCoverTexture] = useState<BinderCoverTexture>('leather');
  const [gridLayout, setGridLayout] = useState<GridLayout>(defaultGridLayout);

  useEffect(() => {
    if (!open) return;
    if (editingBinder) {
      setName(editingBinder.name);
      setSubtitle(editingBinder.subtitle);
      setSpineLabel(editingBinder.spineLabel);
      setGameFocus(editingBinder.gameFocus);
      setCoverTheme(editingBinder.coverTheme);
      setCoverTexture(editingBinder.coverTexture);
      setGridLayout(editingBinder.gridLayout);
    } else {
      setName('');
      setSubtitle('');
      setSpineLabel('VOL. III — ARCHIVE');
      setGameFocus('mixed');
      setCoverTheme('navy');
      setCoverTexture('leather');
      setGridLayout(defaultGridLayout);
    }
  }, [open, editingBinder, defaultGridLayout]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    const now = new Date().toISOString();
    const record: BinderRecord = editingBinder
      ? {
          ...editingBinder,
          name: name.trim(),
          subtitle: subtitle.trim(),
          spineLabel: spineLabel.trim() || 'ARCHIVAL FOLIO',
          gameFocus,
          coverTheme,
          coverTexture,
          gridLayout,
          updatedAt: now,
        }
      : {
          id: generateId('binder'),
          name: name.trim(),
          subtitle: subtitle.trim(),
          spineLabel: spineLabel.trim() || 'ARCHIVAL FOLIO',
          gameFocus,
          coverTheme,
          coverTexture,
          gridLayout,
          pageCount: 2,
          createdAt: now,
          updatedAt: now,
        };
    onSave(record);
    onClose();
  };

  return (
    <dialog
      ref={dialogRef}
      id="binder-editor-dialog"
      className="folio-dialog"
      aria-labelledby="binder-editor-title"
      {...({ closedby: 'any' } as Record<string, string>)}
    >
      <div className="dialog-head">
        <h1 id="binder-editor-title">
          {editingBinder ? 'Customize Binder' : 'Create Archival Binder'}
        </h1>
        <button
          type="button"
          className="btn btn-ghost btn-icon"
          onClick={onClose}
          aria-label="Close binder dialog"
        >
          <X size={18} />
        </button>
      </div>

      <form onSubmit={handleSubmit}>
        <div className="dialog-body">
          {/* Live tactile cover preview */}
          <div
            className={`binder-book-card cover-${coverTheme} tex-${coverTexture}`}
            style={{ minHeight: '138px', marginBottom: '1.2rem', cursor: 'default', transform: 'none' }}
          >
            <div className="binder-book-spine-tag" style={{ marginBottom: '0.4rem' }}>
              {spineLabel || 'ARCHIVAL FOLIO'}
            </div>
            <div className="binder-book-plate" style={{ marginBottom: 0, padding: '0.65rem 0.85rem' }}>
              <div className="binder-book-title" style={{ fontSize: '1.15rem' }}>
                {name || 'Untitled Collector Binder'}
              </div>
              <div className="binder-book-subtitle">
                {subtitle || `${GRID_CONFIG[gridLayout].label} pocket layout`}
              </div>
            </div>
          </div>

          <div className="form-grid">
            <div className="form-field full">
              <label className="form-label" htmlFor="binder-name-input">
                Binder Title *
              </label>
              <input
                id="binder-name-input"
                type="text"
                className="field-input"
                placeholder="e.g., Base Set 1999 Master Folio"
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
                autoFocus
              />
            </div>

            <div className="form-field full">
              <label className="form-label" htmlFor="binder-subtitle-input">
                Subtitle / Description
              </label>
              <input
                id="binder-subtitle-input"
                type="text"
                className="field-input"
                placeholder="e.g., Shadowless holos, graded slabs, and trade staples"
                value={subtitle}
                onChange={(e) => setSubtitle(e.target.value)}
              />
            </div>

            <div className="form-field">
              <label className="form-label" htmlFor="binder-spine-input">
                Spine Embossing Label
              </label>
              <input
                id="binder-spine-input"
                type="text"
                className="field-input font-mono"
                placeholder="VOL. I — BASE"
                maxLength={28}
                value={spineLabel}
                onChange={(e) => setSpineLabel(e.target.value)}
              />
            </div>

            <div className="form-field">
              <label className="form-label" htmlFor="binder-game-select">
                Game Focus
              </label>
              <select
                id="binder-game-select"
                className="field-select"
                value={gameFocus}
                onChange={(e) => setGameFocus(e.target.value as TcgGame | 'mixed')}
              >
                <option value="mixed">Multi-TCG Archive</option>
                <option value="onepiece">One Piece Card Game</option>
                <option value="pokemon">Pokémon TCG</option>
                <option value="mtg">Magic: The Gathering</option>
                <option value="yugioh">Yu-Gi-Oh!</option>
                <option value="custom">Custom / Other Cards</option>
              </select>
            </div>

            <div className="form-field full">
              <span className="form-label">Pocket Grid Layout</span>
              <div className="chip-row">
                {(['2x2', '3x3', '4x3'] as GridLayout[]).map((layout) => (
                  <button
                    key={layout}
                    type="button"
                    className="chip-btn"
                    aria-pressed={gridLayout === layout}
                    onClick={() => setGridLayout(layout)}
                  >
                    {GRID_CONFIG[layout].label} ({GRID_CONFIG[layout].perPage}/page)
                  </button>
                ))}
              </div>
            </div>

            <div className="form-field full">
              <span className="form-label">Cover Color</span>
              <div className="swatch-row">
                {COVER_THEMES.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    className="swatch-btn"
                    style={{ backgroundColor: t.color }}
                    title={t.label}
                    aria-label={t.label}
                    aria-pressed={coverTheme === t.id}
                    onClick={() => setCoverTheme(t.id)}
                  />
                ))}
              </div>
            </div>

            <div className="form-field full">
              <span className="form-label">Cover Material</span>
              <div className="chip-row">
                {COVER_TEXTURES.map((tex) => (
                  <button
                    key={tex.id}
                    type="button"
                    className="chip-btn"
                    aria-pressed={coverTexture === tex.id}
                    onClick={() => setCoverTexture(tex.id)}
                  >
                    {tex.label}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>

        <div className="dialog-foot">
          <button type="button" className="btn btn-ghost" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" id="save-binder-btn" className="btn btn-primary">
            {editingBinder ? 'Save Binder Changes' : 'Create Binder'}
          </button>
        </div>
      </form>
    </dialog>
  );
}
