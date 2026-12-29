import { useEffect, useRef, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  FileSpreadsheet,
  FileText,
  Upload,
  X,
} from 'lucide-react';
import {
  exportCollectionToCsv,
  exportCollectionToNotes,
  exportCollectionToXlsxBuffer,
  parseNotesText,
  parseSpreadsheetBuffer,
  type ImportedRowsResult,
} from '../services/spreadsheetNotes';
import type { BinderRecord, CardRecord } from '../types/tcg';
import { useNativeModalDialog } from '../utils/dialogHelper';

interface DataTransferDialogProps {
  open: boolean;
  initialTab?: 'export' | 'import';
  cards: CardRecord[];
  binders: BinderRecord[];
  currencySymbol: string;
  onClose: () => void;
  onCommitImport: (result: ImportedRowsResult, mode: 'merge' | 'replace') => Promise<void>;
  onNotify: (message: string) => void;
}

export function DataTransferDialog({
  open,
  initialTab = 'export',
  cards,
  binders,
  currencySymbol,
  onClose,
  onCommitImport,
  onNotify,
}: DataTransferDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  useNativeModalDialog(dialogRef, open, onClose);

  const [tab, setTab] = useState<'export' | 'import'>(initialTab);
  const [importMode, setImportMode] = useState<'merge' | 'replace'>('merge');
  const [notesInput, setNotesInput] = useState('');
  const [previewResult, setPreviewResult] = useState<ImportedRowsResult | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) {
      setTab(initialTab);
      setPreviewResult(null);
      setErrorMsg(null);
      setCopied(false);
    }
  }, [open, initialTab]);

  const generatedNotes = exportCollectionToNotes(cards, binders, currencySymbol);

  const triggerDownload = (blob: Blob, filename: string) => {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  };

  const handleExportXlsx = () => {
    const bytes = exportCollectionToXlsxBuffer(cards, binders);
    const blob = new Blob([bytes.buffer as ArrayBuffer], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    });
    const filename = `foliotcg-collection-${new Date().toISOString().slice(0, 10)}.xlsx`;
    triggerDownload(blob, filename);
    onNotify(`Exported Excel workbook "${filename}" (${cards.length} cards across 3 sheets).`);
  };

  const handleExportCsv = () => {
    const csv = exportCollectionToCsv(cards, binders);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const filename = `foliotcg-collection-${new Date().toISOString().slice(0, 10)}.csv`;
    triggerDownload(blob, filename);
    onNotify(`Exported CSV spreadsheet "${filename}" (${cards.length} cards).`);
  };

  const handleExportNotesFile = () => {
    const blob = new Blob([generatedNotes], { type: 'text/markdown;charset=utf-8' });
    const filename = `foliotcg-notes-${new Date().toISOString().slice(0, 10)}.md`;
    triggerDownload(blob, filename);
    onNotify(`Exported structured collector notes "${filename}".`);
  };

  const handleCopyNotes = async () => {
    try {
      await navigator.clipboard.writeText(generatedNotes);
      setCopied(true);
      onNotify('Copied complete collection notes to clipboard.');
      setTimeout(() => setCopied(false), 2200);
    } catch {
      onNotify('Clipboard copy blocked — use Download Notes (.md) instead.');
    }
  };

  const handleImportFile = async (file: File) => {
    setErrorMsg(null);
    setPreviewResult(null);
    try {
      const lower = file.name.toLowerCase();
      if (lower.endsWith('.md') || lower.endsWith('.txt')) {
        const text = await file.text();
        setNotesInput(text);
        const parsed = parseNotesText(
          text,
          importMode === 'replace' ? [] : binders,
          importMode === 'replace' ? [] : cards
        );
        setPreviewResult(parsed);
      } else {
        const buf = await file.arrayBuffer();
        const parsed = parseSpreadsheetBuffer(
          buf,
          importMode === 'replace' ? [] : binders,
          importMode === 'replace' ? [] : cards
        );
        setPreviewResult(parsed);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to read file.');
    }
  };

  const handleParsePastedNotes = () => {
    setErrorMsg(null);
    setPreviewResult(null);
    try {
      const parsed = parseNotesText(
        notesInput,
        importMode === 'replace' ? [] : binders,
        importMode === 'replace' ? [] : cards
      );
      setPreviewResult(parsed);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not parse notes.');
    }
  };

  const handleConfirmImport = async () => {
    if (!previewResult) return;
    await onCommitImport(previewResult, importMode);
    setPreviewResult(null);
    setNotesInput('');
    onClose();
  };

  return (
    <dialog
      ref={dialogRef}
      id="data-transfer-dialog"
      className="folio-dialog wide"
      aria-labelledby="data-transfer-title"
      {...({ closedby: 'any' } as Record<string, string>)}
    >
      <div className="dialog-head">
        <div>
          <h1 id="data-transfer-title">Excel Spreadsheet &amp; Notes Hub</h1>
          <div style={{ fontSize: '0.8rem', color: 'var(--ink-secondary)' }}>
            Import or export all 21 card details via Excel (.xlsx), CSV, or Apple Notes / Markdown.
          </div>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
          <div className="segmented-control" role="tablist" aria-label="Transfer mode">
            <button
              type="button"
              role="tab"
              id="transfer-tab-export"
              className="segmented-btn"
              aria-pressed={tab === 'export'}
              onClick={() => setTab('export')}
            >
              Export Data
            </button>
            <button
              type="button"
              role="tab"
              id="transfer-tab-import"
              className="segmented-btn"
              aria-pressed={tab === 'import'}
              onClick={() => setTab('import')}
            >
              Import Data
            </button>
          </div>
          <button
            type="button"
            className="btn btn-ghost btn-icon"
            onClick={onClose}
            aria-label="Close Excel and Notes hub"
          >
            <X size={18} />
          </button>
        </div>
      </div>

      <div className="dialog-body" style={{ display: 'flex', flexDirection: 'column', gap: '1.1rem' }}>
        {tab === 'export' ? (
          <>
            <div className="transfer-cards-grid">
              <div className="transfer-card">
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.4rem' }}>
                  <FileSpreadsheet size={18} color="var(--brass)" />
                  <strong>Excel Workbook (.xlsx)</strong>
                </div>
                <p style={{ fontSize: '0.82rem', color: 'var(--ink-secondary)', margin: '0 0 0.85rem' }}>
                  Multi-sheet Excel file containing <strong>Cards Collection</strong> (all 21 fields), <strong>Card Sets</strong> summary, and <strong>Binders</strong>.
                </p>
                <button
                  type="button"
                  id="export-xlsx-btn"
                  className="btn btn-primary btn-sm"
                  onClick={handleExportXlsx}
                  disabled={cards.length === 0}
                >
                  <Download size={14} />
                  <span>Download .xlsx ({cards.length} cards)</span>
                </button>
              </div>

              <div className="transfer-card">
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.4rem' }}>
                  <FileSpreadsheet size={18} color="var(--brass)" />
                  <strong>Universal CSV (.csv)</strong>
                </div>
                <p style={{ fontSize: '0.82rem', color: 'var(--ink-secondary)', margin: '0 0 0.85rem' }}>
                  UTF-8 spreadsheet compatible with Excel, Google Sheets, Apple Numbers, and price trackers.
                </p>
                <button
                  type="button"
                  id="export-csv-btn"
                  className="btn btn-sm"
                  onClick={handleExportCsv}
                  disabled={cards.length === 0}
                >
                  <Download size={14} />
                  <span>Download .csv</span>
                </button>
              </div>

              <div className="transfer-card">
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.4rem' }}>
                  <FileText size={18} color="var(--brass)" />
                  <strong>Structured Notes (.md / Text)</strong>
                </div>
                <p style={{ fontSize: '0.82rem', color: 'var(--ink-secondary)', margin: '0 0 0.85rem' }}>
                  Human-readable collection notes grouped by Card Set for Apple Notes, Notion, or Obsidian.
                </p>
                <div style={{ display: 'flex', gap: '0.45rem', flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    id="copy-notes-btn"
                    className="btn btn-sm"
                    onClick={() => void handleCopyNotes()}
                    disabled={cards.length === 0}
                  >
                    {copied ? <Check size={14} /> : <Copy size={14} />}
                    <span>{copied ? 'Copied!' : 'Copy Notes'}</span>
                  </button>
                  <button
                    type="button"
                    id="export-notes-file-btn"
                    className="btn btn-sm"
                    onClick={handleExportNotesFile}
                    disabled={cards.length === 0}
                  >
                    <Download size={14} />
                    <span>Download .md</span>
                  </button>
                </div>
              </div>
            </div>

            <div className="form-field">
              <label className="form-label" htmlFor="export-notes-preview">
                Live Notes Preview (Ready to Paste into Notes App)
              </label>
              <textarea
                id="export-notes-preview"
                className="field-textarea font-mono"
                rows={9}
                readOnly
                value={generatedNotes}
                style={{ fontSize: '0.76rem', lineHeight: 1.5 }}
              />
            </div>
          </>
        ) : (
          <>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.6rem' }}>
              <span style={{ fontSize: '0.85rem', color: 'var(--ink-secondary)' }}>
                Upload an Excel (<code>.xlsx</code>, <code>.xls</code>), <code>.csv</code>, or Notes (<code>.md</code>, <code>.txt</code>) file, or paste card notes below.
              </span>
              <select
                className="field-select compact"
                value={importMode}
                onChange={(e) => setImportMode(e.target.value as 'merge' | 'replace')}
                aria-label="Import merge mode"
              >
                <option value="merge">Merge with Existing Collection</option>
                <option value="replace">Replace Entire Collection</option>
              </select>
            </div>

            <div
              className="dropzone"
              style={{ padding: '1.25rem' }}
              onClick={() => fileInputRef.current?.click()}
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                const file = e.dataTransfer.files?.[0];
                if (file) void handleImportFile(file);
              }}
            >
              <Upload size={24} />
              <strong>Upload Excel (.xlsx), CSV (.csv), or Notes (.md / .txt)</strong>
              <span style={{ fontSize: '0.78rem', color: 'var(--ink-secondary)' }}>
                Auto-maps Name, Game, Set Code, Set Name, Card #, Rarity, Finish, Condition, Grade, Qty, Prices, Binder, Tags &amp; Notes
              </span>
              <input
                ref={fileInputRef}
                id="import-spreadsheet-input"
                type="file"
                accept=".xlsx,.xls,.csv,.md,.txt"
                className="sr-only"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) void handleImportFile(file);
                  e.target.value = '';
                }}
              />
            </div>

            <div className="form-field">
              <label className="form-label" htmlFor="paste-notes-input">
                Or Paste Notes Directly (One card per line or FolioTCG Notes format)
              </label>
              <textarea
                id="paste-notes-input"
                className="field-textarea font-mono"
                rows={5}
                value={notesInput}
                onChange={(e) => setNotesInput(e.target.value)}
                placeholder={'Example:\nMonkey.D.Luffy OP05-119 $2850\nShanks OP01-120 $95\n- **Nami** | Game: One Piece Card Game | Set: Romance Dawn (OP01) | #: OP01-016 | Finish: Parallel | Value: 140'}
                style={{ fontSize: '0.78rem' }}
              />
              <div>
                <button
                  type="button"
                  id="parse-pasted-notes-btn"
                  className="btn btn-sm"
                  disabled={!notesInput.trim()}
                  onClick={handleParsePastedNotes}
                >
                  Parse Notes Preview
                </button>
              </div>
            </div>

            {errorMsg && (
              <div
                style={{
                  padding: '0.7rem 0.9rem',
                  borderRadius: 'var(--radius-md)',
                  border: '1px solid var(--danger)',
                  color: 'var(--danger)',
                  fontSize: '0.84rem',
                }}
              >
                {errorMsg}
              </div>
            )}

            {previewResult && (
              <div
                style={{
                  padding: '0.9rem 1rem',
                  borderRadius: 'var(--radius-md)',
                  background: 'var(--bg-recessed)',
                  border: '1px solid var(--brass)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '0.5rem',
                }}
              >
                <strong>
                  Ready to Import: {previewResult.cards.length} cards
                  {previewResult.newBinders.length > 0
                    ? ` & ${previewResult.newBinders.length} new binder(s)`
                    : ''}
                </strong>
                <div style={{ fontSize: '0.78rem', color: 'var(--ink-secondary)' }}>
                  Preview:{' '}
                  {previewResult.cards
                    .slice(0, 5)
                    .map((c) => `${c.name}${c.cardNumber ? ` (${c.cardNumber})` : ''}`)
                    .join(', ')}
                  {previewResult.cards.length > 5
                    ? ` + ${previewResult.cards.length - 5} more`
                    : ''}
                </div>
              </div>
            )}
          </>
        )}
      </div>

      <div className="dialog-foot">
        <button type="button" className="btn btn-ghost" onClick={onClose}>
          Close
        </button>
        {tab === 'import' && previewResult && (
          <button
            type="button"
            id="confirm-spreadsheet-import-btn"
            className="btn btn-primary"
            onClick={() => void handleConfirmImport()}
          >
            Import {previewResult.cards.length} Cards ({importMode === 'merge' ? 'Merge' : 'Replace'})
          </button>
        )}
      </div>
    </dialog>
  );
}
