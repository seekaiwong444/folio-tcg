import { useEffect, useRef, useState } from 'react';
import {
  Camera,
  CheckCircle2,
  Images,
  Layers,
  Loader2,
  Sparkles,
  Upload,
  X,
} from 'lucide-react';
import { SAMPLE_SCAN_ASSETS } from '../data/sampleData';
import { generateId } from '../db/folioDb';
import {
  captureCardFromVideo,
  normalizeCardImageToDataUrl,
  scanCardImage,
} from '../services/scanner';
import { searchMultiTcgCatalog } from '../services/tcgCatalog';
import {
  CARD_CONDITIONS,
  CARD_FINISHES,
  GAME_LABELS,
  GRADING_COMPANIES,
  PRESET_TAGS,
  type AppSettings,
  type BinderRecord,
  type CardCondition,
  type CardFinish,
  type CardRecord,
  type CatalogMatch,
  type GradingCompany,
  type PreferredArtwork,
  type ScanQueueItem,
  type TcgGame,
} from '../types/tcg';
import { useNativeModalDialog } from '../utils/dialogHelper';

interface ScannerModalProps {
  open: boolean;
  binders: BinderRecord[];
  settings: AppSettings;
  serverGeminiAvailable: boolean;
  initialTarget?: { binderId: string; pageIndex?: number; slotIndex?: number } | null;
  onClose: () => void;
  onAddCards: (
    cards: Array<{
      card: Omit<CardRecord, 'id' | 'createdAt' | 'updatedAt' | 'binderId' | 'pageIndex' | 'slotIndex'>;
      binderId: string | null;
      pageIndex?: number;
      slotIndex?: number;
    }>
  ) => Promise<void>;
}

function createEmptyDraft(): ScanQueueItem['draft'] {
  return {
    name: '',
    game: 'pokemon',
    setName: '',
    setCode: '',
    cardNumber: '',
    rarity: 'Rare',
    finish: 'Normal',
    condition: 'NM',
    grading: { company: 'None', grade: '' },
    quantity: 1,
    purchasePrice: '',
    marketPrice: '',
    preferredImage: 'official',
    tags: [],
    notes: '',
  };
}

export function ScannerModal({
  open,
  binders,
  settings,
  serverGeminiAvailable,
  initialTarget,
  onClose,
  onAddCards,
}: ScannerModalProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  useNativeModalDialog(dialogRef, open, onClose);

  const [scanMode, setScanMode] = useState<'single' | 'batch'>('single');
  const [inputTab, setInputTab] = useState<'capture' | 'camera' | 'samples'>('capture');
  const [gameHint, setGameHint] = useState<TcgGame | 'auto'>('auto');
  const [targetBinderId, setTargetBinderId] = useState<string>('');
  const [queue, setQueue] = useState<ScanQueueItem[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [isDraggingFile, setIsDraggingFile] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [cameraActive, setCameraActive] = useState(false);
  const [manualSearchText, setManualSearchText] = useState('');
  const [manualSearching, setManualSearching] = useState(false);

  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const cameraCaptureInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) {
      setTargetBinderId(initialTarget?.binderId || binders[0]?.id || '');
    } else {
      stopCamera();
    }
  }, [open, initialTarget, binders]);

  useEffect(() => {
    if (!open || inputTab !== 'camera') {
      stopCamera();
    }
  }, [open, inputTab]);

  const stopCamera = () => {
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) track.stop();
      streamRef.current = null;
    }
    setCameraActive(false);
  };

  const startCamera = async () => {
    setCameraError(null);
    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraError('Camera API is not available in this browser. Use Upload or Sample Test Cards instead.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 960 } },
        audio: false,
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }
      setCameraActive(true);
    } catch (err) {
      setCameraError(
        err instanceof Error
          ? `Camera access declined or unavailable (${err.message}). You can upload photos or test with Sample Cards.`
          : 'Unable to start camera.'
      );
    }
  };

  const activeItem = queue.find((q) => q.id === selectedId) ?? queue[0] ?? null;

  const applyMatchToDraft = (item: ScanQueueItem, match: CatalogMatch, matchIndex: number): ScanQueueItem => ({
    ...item,
    selectedMatchIndex: matchIndex,
    draft: {
      ...item.draft,
      name: match.name,
      game: match.game,
      setName: match.setName,
      setCode: match.setCode,
      cardNumber: match.cardNumber,
      rarity: match.rarity,
      marketPrice: match.marketPrice !== null ? String(match.marketPrice) : item.draft.marketPrice,
      preferredImage: match.officialImageUrl ? 'official' : 'scanned',
    },
  });

  const enqueueAndScan = async (
    itemsToScan: Array<{ source: File | Blob | string; fileName: string; hint?: TcgGame | 'auto' }>
  ) => {
    const newEntries: ScanQueueItem[] = [];
    for (const entry of itemsToScan) {
      const previewDataUrl = await normalizeCardImageToDataUrl(entry.source);
      newEntries.push({
        id: generateId('scan'),
        fileName: entry.fileName,
        previewDataUrl,
        status: 'queued',
        selectedMatchIndex: 0,
        draft: createEmptyDraft(),
      });
    }

    if (scanMode === 'single') {
      setQueue(newEntries.slice(0, 1));
      setSelectedId(newEntries[0]?.id ?? null);
    } else {
      setQueue((prev) => [...prev, ...newEntries]);
      if (!selectedId && newEntries[0]) setSelectedId(newEntries[0].id);
    }

    const targets = scanMode === 'single' ? newEntries.slice(0, 1) : newEntries;
    for (let i = 0; i < targets.length; i++) {
      const current = targets[i];
      const sourceObj = itemsToScan[i];
      setQueue((prev) =>
        prev.map((q) => (q.id === current.id ? { ...q, status: 'scanning' } : q))
      );

      try {
        const result = await scanCardImage({
          source: current.previewDataUrl,
          fileNameHint: current.fileName,
          gameHint: sourceObj.hint ?? gameHint,
          enginePreference: settings.scanEngine,
          clientGeminiApiKey: settings.geminiApiKey,
          serverGeminiAvailable,
        });

        const topMatch = result.matches[0];
        setQueue((prev) =>
          prev.map((q) => {
            if (q.id !== current.id) return q;
            return {
              ...q,
              status: 'ready',
              result,
              selectedMatchIndex: 0,
              draft: {
                name: topMatch?.name || result.extracted.name,
                game: topMatch?.game || result.extracted.game,
                setName: topMatch?.setName || result.extracted.setName,
                setCode: topMatch?.setCode || result.extracted.setCode,
                cardNumber: topMatch?.cardNumber || result.extracted.cardNumber,
                rarity: topMatch?.rarity || result.extracted.rarity,
                finish: result.extracted.estimatedFinish,
                condition: result.extracted.estimatedCondition,
                grading: { company: 'None', grade: '' },
                quantity: 1,
                purchasePrice: '',
                marketPrice:
                  topMatch?.marketPrice !== null && topMatch?.marketPrice !== undefined
                    ? String(topMatch.marketPrice)
                    : '',
                preferredImage: topMatch?.officialImageUrl ? 'official' : 'scanned',
                tags: [],
                notes: '',
              },
            };
          })
        );
      } catch (err) {
        setQueue((prev) =>
          prev.map((q) =>
            q.id === current.id
              ? {
                  ...q,
                  status: 'error',
                  errorMessage: err instanceof Error ? err.message : 'Scan failed.',
                }
              : q
          )
        );
      }
    }
  };

  const handleFilesSelected = (files: FileList | null) => {
    if (!files || files.length === 0) return;
    const list = Array.from(files).map((file) => ({
      source: file,
      fileName: file.name,
    }));
    if (list.length > 1 && scanMode === 'single') {
      setScanMode('batch');
    }
    void enqueueAndScan(list);
  };

  const handleCameraCapture = () => {
    if (!videoRef.current) return;
    const dataUrl = captureCardFromVideo(videoRef.current);
    void enqueueAndScan([{ source: dataUrl, fileName: `camera-${Date.now()}.jpg` }]);
  };

  const updateActiveDraft = (patch: Partial<ScanQueueItem['draft']>) => {
    if (!activeItem) return;
    setQueue((prev) =>
      prev.map((q) => (q.id === activeItem.id ? { ...q, draft: { ...q.draft, ...patch } } : q))
    );
  };

  const handleManualCatalogSearch = async () => {
    if (!activeItem || !manualSearchText.trim()) return;
    setManualSearching(true);
    try {
      const matches = await searchMultiTcgCatalog(manualSearchText.trim(), activeItem.draft.game);
      setQueue((prev) =>
        prev.map((q) => {
          if (q.id !== activeItem.id || !q.result) return q;
          return {
            ...q,
            result: { ...q.result, matches },
            selectedMatchIndex: 0,
          };
        })
      );
    } finally {
      setManualSearching(false);
    }
  };

  const buildPayloadFromItem = (item: ScanQueueItem, useInitialSlot: boolean) => {
    const selectedMatch = item.result?.matches[item.selectedMatchIndex];
    const purchase = item.draft.purchasePrice.trim()
      ? Number.parseFloat(item.draft.purchasePrice)
      : null;
    const market = item.draft.marketPrice.trim() ? Number.parseFloat(item.draft.marketPrice) : null;

    return {
      card: {
        name: item.draft.name.trim() || 'Scanned Card',
        game: item.draft.game,
        setName: item.draft.setName.trim(),
        setCode: item.draft.setCode.trim().toUpperCase(),
        cardNumber: item.draft.cardNumber.trim(),
        rarity: item.draft.rarity.trim() || 'Rare',
        finish: item.draft.finish,
        condition: item.draft.condition,
        grading: {
          company: item.draft.grading.company,
          grade: item.draft.grading.company === 'None' ? '' : item.draft.grading.grade.trim(),
        },
        quantity: Math.max(1, item.draft.quantity),
        purchasePrice: purchase !== null && Number.isFinite(purchase) ? purchase : null,
        marketPrice: market !== null && Number.isFinite(market) ? market : null,
        tags: item.draft.tags,
        notes: item.draft.notes.trim(),
        scannedImageDataUrl: item.previewDataUrl,
        officialImageUrl: selectedMatch?.officialImageUrl,
        preferredImage: item.draft.preferredImage,
      },
      binderId: targetBinderId || null,
      pageIndex: useInitialSlot ? initialTarget?.pageIndex : undefined,
      slotIndex: useInitialSlot ? initialTarget?.slotIndex : undefined,
    };
  };

  const handleSaveSingle = async () => {
    if (!activeItem || activeItem.status !== 'ready') return;
    await onAddCards([buildPayloadFromItem(activeItem, Boolean(initialTarget))]);
    setQueue((prev) =>
      prev.map((q) => (q.id === activeItem.id ? { ...q, status: 'saved' } : q))
    );
    if (scanMode === 'single') {
      setQueue([]);
      setSelectedId(null);
      onClose();
    }
  };

  const handleSaveAllReady = async () => {
    const readyItems = queue.filter((q) => q.status === 'ready');
    if (readyItems.length === 0) return;
    await onAddCards(readyItems.map((item, idx) => buildPayloadFromItem(item, idx === 0 && Boolean(initialTarget))));
    setQueue((prev) =>
      prev.map((q) => (q.status === 'ready' ? { ...q, status: 'saved' } : q))
    );
    onClose();
  };

  const readyCount = queue.filter((q) => q.status === 'ready').length;
  const geminiConfigured = serverGeminiAvailable || Boolean(settings.geminiApiKey.trim());

  return (
    <dialog
      ref={dialogRef}
      id="scanner-modal"
      className="folio-dialog wide"
      aria-labelledby="scanner-modal-title"
      {...({ closedby: 'any' } as Record<string, string>)}
    >
      <div className="dialog-head">
        <div>
          <h1 id="scanner-modal-title">Card Scanning Studio</h1>
          <div style={{ fontSize: '0.8rem', color: 'var(--ink-secondary)', display: 'flex', gap: '0.5rem', alignItems: 'center', flexWrap: 'wrap' }}>
            <span>
              Engine:{' '}
              {geminiConfigured && settings.scanEngine !== 'ocr'
                ? 'Gemini Vision (gemini-helium) + Catalog'
                : 'Local Tesseract OCR + Live TCG APIs'}
            </span>
            {initialTarget?.pageIndex !== undefined && initialTarget?.slotIndex !== undefined && (
              <span className="badge badge-brass">
                Target: Sheet {initialTarget.pageIndex + 1}, Pocket {initialTarget.slotIndex + 1}
              </span>
            )}
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
          <div className="segmented-control" role="group" aria-label="Scanning workflow mode">
            <button
              type="button"
              id="scan-mode-single"
              className="segmented-btn"
              aria-pressed={scanMode === 'single'}
              onClick={() => setScanMode('single')}
            >
              Single Confirm
            </button>
            <button
              type="button"
              id="scan-mode-batch"
              className="segmented-btn"
              aria-pressed={scanMode === 'batch'}
              onClick={() => setScanMode('batch')}
            >
              Batch Queue
            </button>
          </div>

          <button
            type="button"
            className="btn btn-ghost btn-icon"
            onClick={onClose}
            aria-label="Close scanner"
          >
            <X size={18} />
          </button>
        </div>
      </div>

      <div className="dialog-body">
        <div className="scanner-layout">
          {/* Left Capture Column */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.9rem' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
              <div className="segmented-control" role="tablist" aria-label="Capture source">
                <button
                  type="button"
                  role="tab"
                  id="scan-tab-capture"
                  className="segmented-btn"
                  aria-pressed={inputTab === 'capture'}
                  onClick={() => setInputTab('capture')}
                >
                  <Upload size={13} style={{ marginRight: 4, verticalAlign: -2 }} />
                  Capture / Upload
                </button>
                <button
                  type="button"
                  role="tab"
                  id="scan-tab-camera"
                  className="segmented-btn"
                  aria-pressed={inputTab === 'camera'}
                  onClick={() => setInputTab('camera')}
                >
                  <Camera size={13} style={{ marginRight: 4, verticalAlign: -2 }} />
                  Live Reticle
                </button>
                <button
                  type="button"
                  role="tab"
                  id="scan-tab-samples"
                  className="segmented-btn"
                  aria-pressed={inputTab === 'samples'}
                  onClick={() => setInputTab('samples')}
                >
                  <Sparkles size={13} style={{ marginRight: 4, verticalAlign: -2 }} />
                  Samples
                </button>
              </div>

              <select
                className="field-select compact"
                style={{ minWidth: '124px', padding: '0.35rem 0.55rem', fontSize: '0.8rem' }}
                value={gameHint}
                onChange={(e) => setGameHint(e.target.value as TcgGame | 'auto')}
                aria-label="Game detection hint"
              >
                <option value="auto">Auto Game</option>
                <option value="onepiece">One Piece TCG</option>
                <option value="pokemon">Pokémon</option>
                <option value="mtg">MTG</option>
                <option value="yugioh">Yu-Gi-Oh!</option>
                <option value="custom">Custom</option>
              </select>
            </div>

            {inputTab === 'capture' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.55rem' }}>
                  <button
                    type="button"
                    id="capture-photo-btn"
                    className="btn btn-primary"
                    style={{ width: '100%', padding: '0.7rem 0.75rem' }}
                    onClick={() => cameraCaptureInputRef.current?.click()}
                  >
                    <Camera size={16} />
                    <span>Capture Photo</span>
                  </button>
                  <button
                    type="button"
                    id="upload-photo-btn"
                    className="btn"
                    style={{ width: '100%', padding: '0.7rem 0.75rem' }}
                    onClick={() => fileInputRef.current?.click()}
                  >
                    <Upload size={16} />
                    <span>Upload Photo</span>
                  </button>
                </div>

                <div
                  className={`dropzone ${isDraggingFile ? 'active' : ''}`}
                  onClick={() => fileInputRef.current?.click()}
                  onDragOver={(e) => {
                    e.preventDefault();
                    setIsDraggingFile(true);
                  }}
                  onDragLeave={() => setIsDraggingFile(false)}
                  onDrop={(e) => {
                    e.preventDefault();
                    setIsDraggingFile(false);
                    handleFilesSelected(e.dataTransfer.files);
                  }}
                >
                  <Images size={28} strokeWidth={1.6} />
                  <strong>Drop card photo(s) here or click to browse</strong>
                  <span style={{ fontSize: '0.78rem', color: 'var(--ink-secondary)' }}>
                    Supports One Piece (OP/ST/EB), Pokémon, MTG &amp; Yu-Gi-Oh! photos (JPG, PNG, WebP)
                  </span>
                </div>

                <button
                  type="button"
                  className="btn btn-sm"
                  style={{ width: '100%' }}
                  onClick={() => {
                    setInputTab('camera');
                    void startCamera();
                  }}
                >
                  <Camera size={14} />
                  <span>Open Live 2.5×3.5 Alignment Camera</span>
                </button>

                <input
                  ref={cameraCaptureInputRef}
                  type="file"
                  accept="image/*"
                  capture="environment"
                  className="sr-only"
                  onChange={(e) => {
                    handleFilesSelected(e.target.files);
                    e.target.value = '';
                  }}
                />
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  multiple={scanMode === 'batch'}
                  className="sr-only"
                  onChange={(e) => {
                    handleFilesSelected(e.target.files);
                    e.target.value = '';
                  }}
                />
              </div>
            )}

            {inputTab === 'samples' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.65rem' }}>
                <div style={{ fontSize: '0.82rem', color: 'var(--ink-secondary)' }}>
                  Click any photographed sample card below to test OCR &amp; catalog matching immediately:
                </div>
                <div className="sample-scans-grid">
                  {SAMPLE_SCAN_ASSETS.map((sample) => (
                    <button
                      key={sample.id}
                      type="button"
                      id={sample.id}
                      className="sample-scan-btn"
                      onClick={() =>
                        void enqueueAndScan([
                          { source: sample.imageUrl, fileName: `${sample.id}.jpg`, hint: sample.game },
                        ])
                      }
                    >
                      <img src={sample.imageUrl} alt={sample.label} />
                      <span>{sample.label.split('(')[0].trim()}</span>
                    </button>
                  ))}
                </div>
                {scanMode === 'batch' && (
                  <button
                    type="button"
                    id="batch-scan-demo-pack-btn"
                    className="btn btn-sm"
                    onClick={() =>
                      void enqueueAndScan(
                        SAMPLE_SCAN_ASSETS.slice(0, 3).map((s) => ({
                          source: s.imageUrl,
                          fileName: `${s.id}.jpg`,
                          hint: s.game,
                        }))
                      )
                    }
                  >
                    <Layers size={14} />
                    <span>Queue 3 Sample Cards at Once</span>
                  </button>
                )}
              </div>
            )}

            {inputTab === 'camera' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.65rem' }}>
                <div className="camera-stage">
                  {cameraActive ? (
                    <>
                      <video
                        ref={videoRef}
                        className="camera-video"
                        playsInline
                        muted
                        autoPlay
                      />
                      <div className="card-reticle" aria-hidden="true">
                        <span className="reticle-label">ALIGN CARD (2.5 × 3.5)</span>
                      </div>
                    </>
                  ) : (
                    <div style={{ padding: '1.5rem', textAlign: 'center', color: '#dfd5c6' }}>
                      <Camera size={32} style={{ marginBottom: '0.5rem', opacity: 0.8 }} />
                      <div style={{ fontSize: '0.88rem', marginBottom: '0.8rem' }}>
                        {cameraError || 'Align your trading card inside the brass frame to auto-crop and identify.'}
                      </div>
                      <button type="button" className="btn btn-primary btn-sm" onClick={() => void startCamera()}>
                        Enable Camera
                      </button>
                    </div>
                  )}
                </div>
                {cameraActive && (
                  <button
                    type="button"
                    className="btn btn-primary"
                    onClick={handleCameraCapture}
                  >
                    <Camera size={16} />
                    <span>Capture &amp; Identify Card</span>
                  </button>
                )}
              </div>
            )}

            {scanMode === 'batch' && queue.length > 0 && (
              <div>
                <div className="form-label" style={{ marginBottom: '0.45rem' }}>
                  Batch Queue ({queue.length})
                </div>
                <div className="batch-queue-list">
                  {queue.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      className={`batch-item ${activeItem?.id === item.id ? 'selected' : ''}`}
                      onClick={() => setSelectedId(item.id)}
                    >
                      <img src={item.previewDataUrl} alt="" />
                      <div style={{ flex: 1, textAlign: 'left', minWidth: 0 }}>
                        <div style={{ fontWeight: 600, fontSize: '0.84rem', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          {item.draft.name || item.fileName}
                        </div>
                        <div style={{ fontSize: '0.74rem', color: 'var(--ink-muted)' }}>
                          {item.status === 'scanning'
                            ? 'Identifying card…'
                            : item.status === 'ready'
                              ? `${GAME_LABELS[item.draft.game]} • ${item.draft.cardNumber || item.draft.setCode || 'Ready'}`
                              : item.status === 'saved'
                                ? 'Saved to collection'
                                : item.status === 'error'
                                  ? item.errorMessage
                                  : 'Waiting in queue'}
                        </div>
                      </div>
                      {item.status === 'scanning' && <Loader2 size={16} className="spin" />}
                      {item.status === 'ready' && <span className="badge badge-brass">Ready</span>}
                      {item.status === 'saved' && <CheckCircle2 size={16} color="var(--success)" />}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Right Review & Confirmation Column */}
          <div>
            {!activeItem ? (
              <div
                style={{
                  border: '1px dashed var(--border-strong)',
                  borderRadius: 'var(--radius-lg)',
                  padding: '2.5rem 1.5rem',
                  textAlign: 'center',
                  color: 'var(--ink-secondary)',
                }}
              >
                <Sparkles size={28} strokeWidth={1.6} style={{ marginBottom: '0.6rem', color: 'var(--brass)' }} />
                <h2 style={{ fontSize: '1.15rem', marginBottom: '0.35rem', color: 'var(--ink-primary)' }}>
                  Ready to Identify Cards
                </h2>
                <p style={{ fontSize: '0.88rem', margin: 0 }}>
                  Capture from your camera, upload card photos, or tap a built-in Sample Card on the left to extract card metadata, match official artwork &amp; prices, and slot it directly into your binder.
                </p>
              </div>
            ) : activeItem.status === 'scanning' || activeItem.status === 'queued' ? (
              <div
                style={{
                  border: '1px solid var(--border-subtle)',
                  borderRadius: 'var(--radius-lg)',
                  padding: '2.4rem 1.5rem',
                  textAlign: 'center',
                  background: 'var(--bg-elevated)',
                }}
              >
                <img
                  src={activeItem.previewDataUrl}
                  alt="Card being scanned"
                  style={{
                    width: '124px',
                    aspectRatio: '2.5 / 3.5',
                    objectFit: 'cover',
                    borderRadius: '8px',
                    marginBottom: '0.85rem',
                    boxShadow: 'var(--shadow-card)',
                  }}
                />
                <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', gap: '0.5rem', fontWeight: 600 }}>
                  <Loader2 size={18} />
                  <span>Analyzing card artwork, title &amp; set number…</span>
                </div>
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.95rem' }}>
                {activeItem.result && (
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      flexWrap: 'wrap',
                      gap: '0.5rem',
                      padding: '0.55rem 0.85rem',
                      borderRadius: 'var(--radius-md)',
                      background: 'var(--bg-recessed)',
                      fontSize: '0.78rem',
                    }}
                  >
                    <span className="font-mono">
                      Engine: <strong>{activeItem.result.engineUsed}</strong> • Confidence{' '}
                      {Math.round(activeItem.result.extracted.confidence * 100)}% ({activeItem.result.durationMs}ms)
                    </span>
                    {activeItem.result.warning && (
                      <span style={{ color: 'var(--brass)' }}>{activeItem.result.warning}</span>
                    )}
                  </div>
                )}

                {/* Side-by-side Artwork Source Toggle + Catalog Matches */}
                <div style={{ display: 'flex', gap: '1rem', alignItems: 'flex-start', flexWrap: 'wrap' }}>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem', alignItems: 'center' }}>
                    <img
                      src={
                        activeItem.draft.preferredImage === 'official' &&
                        activeItem.result?.matches[activeItem.selectedMatchIndex]?.officialImageUrl
                          ? activeItem.result.matches[activeItem.selectedMatchIndex].officialImageUrl
                          : activeItem.previewDataUrl
                      }
                      alt={activeItem.draft.name}
                      style={{
                        width: '108px',
                        aspectRatio: '2.5 / 3.5',
                        objectFit: 'cover',
                        borderRadius: '8px',
                        boxShadow: 'var(--shadow-card)',
                      }}
                    />
                    <div className="segmented-control" role="group" aria-label="Preferred artwork">
                      <button
                        type="button"
                        className="segmented-btn"
                        style={{ padding: '0.2rem 0.45rem', fontSize: '0.72rem' }}
                        aria-pressed={activeItem.draft.preferredImage === 'official'}
                        onClick={() => updateActiveDraft({ preferredImage: 'official' as PreferredArtwork })}
                      >
                        Official
                      </button>
                      <button
                        type="button"
                        className="segmented-btn"
                        style={{ padding: '0.2rem 0.45rem', fontSize: '0.72rem' }}
                        aria-pressed={activeItem.draft.preferredImage === 'scanned'}
                        onClick={() => updateActiveDraft({ preferredImage: 'scanned' as PreferredArtwork })}
                      >
                        Scanned
                      </button>
                    </div>
                  </div>

                  <div style={{ flex: 1, minWidth: '220px', display: 'flex', flexDirection: 'column', gap: '0.55rem' }}>
                    <div style={{ display: 'flex', gap: '0.4rem' }}>
                      <input
                        className="field-input"
                        style={{ padding: '0.38rem 0.65rem', fontSize: '0.82rem' }}
                        placeholder="Refine catalog match (e.g., Charizard, Black Lotus)…"
                        value={manualSearchText}
                        onChange={(e) => setManualSearchText(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            void handleManualCatalogSearch();
                          }
                        }}
                      />
                      <button
                        type="button"
                        className="btn btn-sm"
                        disabled={manualSearching}
                        onClick={() => void handleManualCatalogSearch()}
                      >
                        {manualSearching ? '…' : 'Lookup'}
                      </button>
                    </div>

                    {activeItem.result && activeItem.result.matches.length > 0 && (
                      <div className="match-strip" aria-label="Catalog candidates">
                        {activeItem.result.matches.slice(0, 6).map((m, idx) => (
                          <button
                            key={m.id}
                            type="button"
                            className={`match-option ${activeItem.selectedMatchIndex === idx ? 'selected' : ''}`}
                            onClick={() =>
                              setQueue((prev) =>
                                prev.map((q) => (q.id === activeItem.id ? applyMatchToDraft(q, m, idx) : q))
                              )
                            }
                          >
                            {m.officialImageUrl && <img src={m.officialImageUrl} alt="" />}
                            <div style={{ minWidth: 0 }}>
                              <div style={{ fontSize: '0.74rem', fontWeight: 700, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                {m.name}
                              </div>
                              <div style={{ fontSize: '0.66rem', color: 'var(--ink-muted)' }}>
                                {m.setCode} {m.cardNumber}
                              </div>
                            </div>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                </div>

                {/* Review & Edit Metadata Form */}
                <div className="form-grid">
                  <div className="form-field full">
                    <label className="form-label" htmlFor="scan-draft-name">
                      Card Name
                    </label>
                    <input
                      id="scan-draft-name"
                      className="field-input"
                      value={activeItem.draft.name}
                      onChange={(e) => updateActiveDraft({ name: e.target.value })}
                    />
                  </div>

                  <div className="form-field">
                    <label className="form-label" htmlFor="scan-draft-game">
                      Game
                    </label>
                    <select
                      id="scan-draft-game"
                      className="field-select"
                      value={activeItem.draft.game}
                      onChange={(e) => updateActiveDraft({ game: e.target.value as TcgGame })}
                    >
                      <option value="onepiece">One Piece Card Game</option>
                      <option value="pokemon">Pokémon TCG</option>
                      <option value="mtg">Magic: The Gathering</option>
                      <option value="yugioh">Yu-Gi-Oh!</option>
                      <option value="custom">Custom / Archive</option>
                    </select>
                  </div>

                  <div className="form-field">
                    <label className="form-label" htmlFor="scan-draft-set">
                      Set &amp; Collector #
                    </label>
                    <div style={{ display: 'flex', gap: '0.35rem' }}>
                      <input
                        id="scan-draft-set"
                        className="field-input"
                        placeholder="Set Name"
                        value={activeItem.draft.setName}
                        onChange={(e) => updateActiveDraft({ setName: e.target.value })}
                      />
                      <input
                        className="field-input font-mono"
                        style={{ width: '96px' }}
                        placeholder="004/102"
                        value={activeItem.draft.cardNumber}
                        onChange={(e) => updateActiveDraft({ cardNumber: e.target.value })}
                      />
                    </div>
                  </div>

                  <div className="form-field">
                    <label className="form-label" htmlFor="scan-draft-finish">
                      Finish
                    </label>
                    <select
                      id="scan-draft-finish"
                      className="field-select"
                      value={activeItem.draft.finish}
                      onChange={(e) => updateActiveDraft({ finish: e.target.value as CardFinish })}
                    >
                      {CARD_FINISHES.map((f) => (
                        <option key={f} value={f}>
                          {f}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="form-field">
                    <label className="form-label" htmlFor="scan-draft-condition">
                      Condition / Grading
                    </label>
                    <div style={{ display: 'flex', gap: '0.35rem' }}>
                      <select
                        id="scan-draft-condition"
                        className="field-select"
                        style={{ width: '82px' }}
                        value={activeItem.draft.condition}
                        onChange={(e) =>
                          updateActiveDraft({ condition: e.target.value as CardCondition })
                        }
                      >
                        {CARD_CONDITIONS.map((c) => (
                          <option key={c} value={c}>
                            {c}
                          </option>
                        ))}
                      </select>
                      <select
                        className="field-select"
                        value={activeItem.draft.grading.company}
                        onChange={(e) =>
                          updateActiveDraft({
                            grading: {
                              ...activeItem.draft.grading,
                              company: e.target.value as GradingCompany,
                            },
                          })
                        }
                        aria-label="Grading company"
                      >
                        {GRADING_COMPANIES.map((co) => (
                          <option key={co} value={co}>
                            {co === 'None' ? 'Raw' : co}
                          </option>
                        ))}
                      </select>
                      {activeItem.draft.grading.company !== 'None' && (
                        <input
                          className="field-input font-mono"
                          style={{ width: '68px' }}
                          placeholder="10"
                          value={activeItem.draft.grading.grade}
                          onChange={(e) =>
                            updateActiveDraft({
                              grading: { ...activeItem.draft.grading, grade: e.target.value },
                            })
                          }
                        />
                      )}
                    </div>
                  </div>

                  <div className="form-field">
                    <label className="form-label" htmlFor="scan-draft-market">
                      Market Value ({settings.currencySymbol})
                    </label>
                    <input
                      id="scan-draft-market"
                      type="number"
                      step="0.01"
                      className="field-input font-mono"
                      placeholder="0.00"
                      value={activeItem.draft.marketPrice}
                      onChange={(e) => updateActiveDraft({ marketPrice: e.target.value })}
                    />
                  </div>

                  <div className="form-field">
                    <label className="form-label" htmlFor="scan-draft-binder">
                      Target Binder
                    </label>
                    <select
                      id="scan-draft-binder"
                      className="field-select"
                      value={targetBinderId}
                      onChange={(e) => setTargetBinderId(e.target.value)}
                    >
                      <option value="">Vault only (unslotted)</option>
                      {binders.map((b) => (
                        <option key={b.id} value={b.id}>
                          {b.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="form-field full">
                    <span className="form-label">Tags</span>
                    <div className="chip-row">
                      {PRESET_TAGS.map((tag) => (
                        <button
                          key={tag}
                          type="button"
                          className="chip-btn"
                          aria-pressed={activeItem.draft.tags.includes(tag)}
                          onClick={() => {
                            const has = activeItem.draft.tags.includes(tag);
                            updateActiveDraft({
                              tags: has
                                ? activeItem.draft.tags.filter((t) => t !== tag)
                                : [...activeItem.draft.tags, tag],
                            });
                          }}
                        >
                          {tag}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      <div className="dialog-foot">
        <button type="button" className="btn btn-ghost" onClick={onClose}>
          Close
        </button>

        {scanMode === 'batch' && readyCount > 1 && (
          <button
            type="button"
            id="save-all-batch-btn"
            className="btn btn-primary"
            onClick={() => void handleSaveAllReady()}
          >
            Add All {readyCount} Ready Cards to Binder
          </button>
        )}

        {activeItem && activeItem.status === 'ready' && (
          <button
            type="button"
            id="save-scanned-card-btn"
            className="btn btn-primary"
            onClick={() => void handleSaveSingle()}
          >
            Add &ldquo;{activeItem.draft.name || 'Card'}&rdquo; to Collection
          </button>
        )}
      </div>
    </dialog>
  );
}
