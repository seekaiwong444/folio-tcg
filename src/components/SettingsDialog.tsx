import { useRef, useState } from 'react';
import { Download, RotateCcw, Trash2, Upload, X } from 'lucide-react';
import {
  exportBackupJson,
  validateBackupPayload,
} from '../db/folioDb';
import type {
  AppSettings,
  FolioBackupV1,
  GridLayout,
  ScanEnginePreference,
  ThemePreference,
} from '../types/tcg';
import { useNativeModalDialog } from '../utils/dialogHelper';

interface SettingsDialogProps {
  open: boolean;
  settings: AppSettings;
  systemDark: boolean;
  serverGeminiAvailable: boolean;
  onClose: () => void;
  onUpdateSettings: (next: AppSettings) => void;
  onImportBackup: (backup: FolioBackupV1, mode: 'merge' | 'replace') => Promise<void>;
  onResetDemo: () => Promise<void>;
  onClearAll: () => Promise<void>;
  onNotify: (message: string) => void;
}

export function SettingsDialog({
  open,
  settings,
  systemDark,
  serverGeminiAvailable,
  onClose,
  onUpdateSettings,
  onImportBackup,
  onResetDemo,
  onClearAll,
  onNotify,
}: SettingsDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  useNativeModalDialog(dialogRef, open, onClose);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const [importMode, setImportMode] = useState<'merge' | 'replace'>('merge');
  const [confirmClear, setConfirmClear] = useState(false);

  const patch = (partial: Partial<AppSettings>) => {
    onUpdateSettings({ ...settings, ...partial });
  };

  const handleExportJson = async () => {
    const payload = await exportBackupJson();
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `foliotcg-backup-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
    onNotify(`Exported JSON backup (${payload.binders.length} binders, ${payload.cards.length} cards).`);
  };

  const handleImportFile = async (file: File) => {
    try {
      const text = await file.text();
      const parsed = validateBackupPayload(JSON.parse(text));
      await onImportBackup(parsed, importMode);
      onNotify(
        `Imported ${parsed.cards.length} cards & ${parsed.binders.length} binders (${importMode}).`
      );
      onClose();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to parse JSON backup file.');
    }
  };

  return (
    <dialog
      ref={dialogRef}
      id="settings-dialog"
      className="folio-dialog"
      aria-labelledby="settings-dialog-title"
      {...({ closedby: 'any' } as Record<string, string>)}
    >
      <div className="dialog-head">
        <h1 id="settings-dialog-title">Settings, AI Scanner &amp; Backups</h1>
        <button
          type="button"
          className="btn btn-ghost btn-icon"
          onClick={onClose}
          aria-label="Close settings"
        >
          <X size={18} />
        </button>
      </div>

      <div className="dialog-body" style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
        {/* Tri-State Theme Selector per Modern Web Guidance */}
        <div className="form-field">
          <span className="form-label">Appearance Theme</span>
          <div className="segmented-control" role="group" aria-label="Color scheme preference">
            {(
              [
                { id: 'system', label: `System (${systemDark ? 'Dark' : 'Light'})` },
                { id: 'light', label: 'Archival Light' },
                { id: 'dark', label: 'Walnut Dark' },
              ] as Array<{ id: ThemePreference; label: string }>
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                id={`theme-opt-${opt.id}`}
                className="segmented-btn"
                style={{ flex: 1 }}
                aria-pressed={settings.theme === opt.id}
                onClick={() => patch({ theme: opt.id })}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        {/* Scanner Engine & Gemini API Key */}
        <div
          style={{
            padding: '1rem',
            borderRadius: 'var(--radius-md)',
            background: 'var(--bg-recessed)',
            border: '1px solid var(--border-subtle)',
            display: 'flex',
            flexDirection: 'column',
            gap: '0.75rem',
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.4rem' }}>
            <strong style={{ fontSize: '0.92rem' }}>Hybrid Card Recognition</strong>
            <span className="badge badge-brass">
              {serverGeminiAvailable ? 'Server GEMINI_API_KEY active' : 'Zero-key OCR ready'}
            </span>
          </div>

          <div className="form-field">
            <label className="form-label" htmlFor="settings-engine-select">
              Preferred Scanner Engine
            </label>
            <select
              id="settings-engine-select"
              className="field-select"
              value={settings.scanEngine}
              onChange={(e) => patch({ scanEngine: e.target.value as ScanEnginePreference })}
            >
              <option value="auto">Auto (Gemini Vision if key present, else local OCR)</option>
              <option value="gemini">Prefer Gemini Vision (gemini-helium)</option>
              <option value="ocr">Local Browser OCR Only (Tesseract.js, offline-friendly)</option>
            </select>
          </div>

          <div className="form-field">
            <label className="form-label" htmlFor="settings-gemini-key">
              Optional Client Gemini API Key (Stored Locally Only)
            </label>
            <input
              id="settings-gemini-key"
              type="password"
              className="field-input font-mono"
              placeholder="Paste AIza… key or leave blank for zero-key OCR"
              value={settings.geminiApiKey}
              onChange={(e) => patch({ geminiApiKey: e.target.value })}
            />
            <span style={{ fontSize: '0.76rem', color: 'var(--ink-muted)' }}>
              Never included in JSON exports. Uses <code>gemini-helium</code> structured vision output when provided.
            </span>
          </div>
        </div>

        {/* Collector Profile Defaults */}
        <div className="form-grid">
          <div className="form-field">
            <label className="form-label" htmlFor="settings-collector-name">
              Collector Name (Booklet Cover)
            </label>
            <input
              id="settings-collector-name"
              className="field-input"
              value={settings.collectorName}
              onChange={(e) => patch({ collectorName: e.target.value })}
            />
          </div>

          <div className="form-field">
            <label className="form-label" htmlFor="settings-default-grid">
              Default Binder Grid
            </label>
            <select
              id="settings-default-grid"
              className="field-select"
              value={settings.defaultGridLayout}
              onChange={(e) => patch({ defaultGridLayout: e.target.value as GridLayout })}
            >
              <option value="2x2">2×2 Playfolio</option>
              <option value="3x3">3×3 Archival</option>
              <option value="4x3">4×3 Master Set</option>
            </select>
          </div>
        </div>

        {/* JSON Backup & Restore */}
        <div
          style={{
            padding: '1rem',
            borderRadius: 'var(--radius-md)',
            background: 'var(--bg-recessed)',
            border: '1px solid var(--border-subtle)',
            display: 'flex',
            flexDirection: 'column',
            gap: '0.75rem',
          }}
        >
          <strong style={{ fontSize: '0.92rem' }}>Local Storage &amp; JSON Backup</strong>
          <div style={{ display: 'flex', gap: '0.55rem', flexWrap: 'wrap', alignItems: 'center' }}>
            <button
              type="button"
              id="export-json-backup-btn"
              className="btn"
              onClick={() => void handleExportJson()}
            >
              <Download size={15} />
              <span>Export JSON Backup</span>
            </button>

            <select
              className="field-select compact"
              value={importMode}
              onChange={(e) => setImportMode(e.target.value as 'merge' | 'replace')}
              aria-label="Backup import strategy"
            >
              <option value="merge">Import: Merge</option>
              <option value="replace">Import: Replace All</option>
            </select>

            <button
              type="button"
              id="import-json-backup-btn"
              className="btn"
              onClick={() => fileInputRef.current?.click()}
            >
              <Upload size={15} />
              <span>Import JSON</span>
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept="application/json,.json"
              className="sr-only"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) void handleImportFile(file);
                e.target.value = '';
              }}
            />
          </div>

          <div
            style={{
              display: 'flex',
              gap: '0.55rem',
              flexWrap: 'wrap',
              paddingTop: '0.65rem',
              borderTop: '1px solid var(--border-subtle)',
            }}
          >
            <button
              type="button"
              id="reset-demo-data-btn"
              className="btn btn-sm"
              onClick={() => {
                void onResetDemo().then(() => {
                  onNotify('Restored Starter Showcase binders and demo cards.');
                  onClose();
                });
              }}
            >
              <RotateCcw size={14} />
              <span>Restore Demo Showcase</span>
            </button>

            {!confirmClear ? (
              <button
                type="button"
                className="btn btn-danger btn-sm"
                onClick={() => setConfirmClear(true)}
              >
                <Trash2 size={14} />
                <span>Clear All &amp; Start Fresh</span>
              </button>
            ) : (
              <button
                type="button"
                id="confirm-clear-all-btn"
                className="btn btn-danger btn-sm"
                onClick={() => {
                  void onClearAll().then(() => {
                    setConfirmClear(false);
                    onNotify('Cleared collection. Ready to create a fresh binder.');
                    onClose();
                  });
                }}
              >
                Confirm Erase Everything
              </button>
            )}
          </div>
        </div>
      </div>

      <div className="dialog-foot">
        <button type="button" className="btn btn-primary" onClick={onClose}>
          Done
        </button>
      </div>
    </dialog>
  );
}
