import { useCallback, useEffect, useState } from 'react';
import { CheckCircle2 } from 'lucide-react';
import { AppHeader, type AppTab } from './components/AppHeader';
import { BinderEditorDialog } from './components/BinderEditorDialog';
import { BinderShelf } from './components/BinderShelf';
import { BinderSpread } from './components/BinderSpread';
import { BookletExportModal } from './components/BookletExportModal';
import { CardDetailDialog } from './components/CardDetailDialog';
import { DashboardView } from './components/DashboardView';
import { DataTransferDialog } from './components/DataTransferDialog';
import { ScannerModal } from './components/ScannerModal';
import { SettingsDialog } from './components/SettingsDialog';
import { VaultView } from './components/VaultView';
import {
  clearAllCollectionData,
  deleteBinder,
  deleteCard,
  findNextOpenSlot,
  generateId,
  getAllData,
  importBackupJson,
  initializeFolioData,
  loadSettings,
  moveCardToSlot,
  putBinder,
  putCard,
  reflowBinderCardsForLayout,
  resetToDemoData,
  saveSettings,
} from './db/folioDb';
import { checkServerGeminiStatus } from './services/scanner';
import {
  exportCollectionToNotes,
  exportCollectionToXlsxBuffer,
  type ImportedRowsResult,
} from './services/spreadsheetNotes';
import type {
  AppSettings,
  BinderRecord,
  CardRecord,
  FolioBackupV1,
  GridLayout,
} from './types/tcg';

export function App() {
  const [loading, setLoading] = useState(true);
  const [binders, setBinders] = useState<BinderRecord[]>([]);
  const [cards, setCards] = useState<CardRecord[]>([]);
  const [settings, setSettings] = useState<AppSettings>(() => loadSettings());
  const [serverGeminiAvailable, setServerGeminiAvailable] = useState(false);

  const [systemDark, setSystemDark] = useState(() =>
    typeof window !== 'undefined'
      ? window.matchMedia('(prefers-color-scheme: dark)').matches
      : false
  );

  // Navigation state
  const [activeTab, setActiveTab] = useState<AppTab>('binders');
  const [activeBinderId, setActiveBinderId] = useState<string | null>(null);

  // Dialog states
  const [scannerOpen, setScannerOpen] = useState(false);
  const [scannerTarget, setScannerTarget] = useState<{
    binderId: string;
    pageIndex?: number;
    slotIndex?: number;
  } | null>(null);
  const [bookletOpen, setBookletOpen] = useState(false);
  const [bookletBinderId, setBookletBinderId] = useState<string | 'all'>('all');
  const [dataTransferOpen, setDataTransferOpen] = useState(false);
  const [dataTransferTab, setDataTransferTab] = useState<'export' | 'import'>('export');
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [binderEditorOpen, setBinderEditorOpen] = useState(false);
  const [editingBinder, setEditingBinder] = useState<BinderRecord | null>(null);
  const [selectedCard, setSelectedCard] = useState<CardRecord | null>(null);

  // Toast feedback
  const [toast, setToast] = useState<string | null>(null);

  const notify = useCallback((message: string) => {
    setToast(message);
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 3800);
    return () => clearTimeout(timer);
  }, [toast]);

  // Listen to OS color scheme changes & cross-tab storage sync per Modern Web Guidance
  useEffect(() => {
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const onMqChange = (e: MediaQueryListEvent) => setSystemDark(e.matches);
    mq.addEventListener('change', onMqChange);

    const onStorage = () => {
      const latest = loadSettings();
      setSettings(latest);
      saveSettings(latest);
    };
    window.addEventListener('storage', onStorage);

    // Ensure meta tag matches saved preference on mount
    saveSettings(settings);

    return () => {
      mq.removeEventListener('change', onMqChange);
      window.removeEventListener('storage', onStorage);
    };
  }, []);

  // Load IndexedDB data & check Gemini server proxy status
  useEffect(() => {
    let mounted = true;
    Promise.all([initializeFolioData(), checkServerGeminiStatus()]).then(([data, status]) => {
      if (!mounted) return;
      setBinders(data.binders);
      setCards(data.cards);
      setServerGeminiAvailable(status.serverGeminiAvailable);
      setLoading(false);
    });
    return () => {
      mounted = false;
    };
  }, []);

  const resolvedDark =
    settings.theme === 'dark' ? true : settings.theme === 'light' ? false : systemDark;

  const handleQuickToggleTheme = () => {
    const target = resolvedDark ? 'light' : 'dark';
    const nextTheme = target === (systemDark ? 'dark' : 'light') ? 'system' : target;
    const next = { ...settings, theme: nextTheme } as AppSettings;
    setSettings(next);
    saveSettings(next);
  };

  const handleUpdateSettings = (next: AppSettings) => {
    setSettings(next);
    saveSettings(next);
  };

  const refreshData = async () => {
    const fresh = await getAllData();
    setBinders(fresh.binders);
    setCards(fresh.cards);
    return fresh;
  };

  const handleSaveBinder = async (binder: BinderRecord) => {
    const isEdit = binders.some((b) => b.id === binder.id);
    await putBinder(binder);
    await refreshData();
    notify(isEdit ? `Updated binder "${binder.name}".` : `Created binder "${binder.name}".`);
  };

  const handleDeleteBinder = async (binder: BinderRecord) => {
    await deleteBinder(binder.id);
    if (activeBinderId === binder.id) setActiveBinderId(null);
    await refreshData();
    notify(`Deleted binder "${binder.name}". Its cards remain safe in your Vault.`);
  };

  const handleChangeGridLayout = async (binder: BinderRecord, gridLayout: GridLayout) => {
    const updated = await reflowBinderCardsForLayout(binder.id, gridLayout);
    setBinders(updated.binders);
    setCards(updated.cards);
    notify(`Switched "${binder.name}" to ${gridLayout.replace('x', '×')} pockets.`);
  };

  const handleAddPages = async (binder: BinderRecord) => {
    await putBinder({ ...binder, pageCount: binder.pageCount + 2 });
    await refreshData();
    notify(`Added 2 archival sheets to "${binder.name}".`);
  };

  const handleMoveCardToSlot = async (
    cardId: string,
    binderId: string,
    pageIndex: number,
    slotIndex: number
  ) => {
    const updated = await moveCardToSlot(cardId, binderId, pageIndex, slotIndex);
    setBinders(updated.binders);
    setCards(updated.cards);
  };

  const handleSlotCardIntoBinder = async (cardId: string, binderId: string) => {
    const binder = binders.find((b) => b.id === binderId);
    if (!binder) return;
    const openSlot = findNextOpenSlot(binder, cards);
    const updated = await moveCardToSlot(cardId, binder.id, openSlot.pageIndex, openSlot.slotIndex);
    setBinders(updated.binders);
    setCards(updated.cards);
    notify(`Placed card into "${binder.name}" (Sheet ${openSlot.pageIndex + 1}, Pocket ${openSlot.slotIndex + 1}).`);
  };

  const handleAddScannedOrManualCards = async (
    entries: Array<{
      card: Omit<CardRecord, 'id' | 'createdAt' | 'updatedAt' | 'binderId' | 'pageIndex' | 'slotIndex'>;
      binderId: string | null;
      pageIndex?: number;
      slotIndex?: number;
    }>
  ) => {
    const currentData = await getAllData();
    let workingCards = [...currentData.cards];
    const workingBinders = [...currentData.binders];

    for (const entry of entries) {
      const now = new Date().toISOString();
      let pageIndex: number | null = null;
      let slotIndex: number | null = null;
      const targetBinder = entry.binderId
        ? workingBinders.find((b) => b.id === entry.binderId) ?? null
        : null;

      if (targetBinder) {
        if (entry.pageIndex !== undefined && entry.slotIndex !== undefined) {
          const occupied = workingCards.some(
            (c) =>
              c.binderId === targetBinder.id &&
              c.pageIndex === entry.pageIndex &&
              c.slotIndex === entry.slotIndex
          );
          if (!occupied) {
            pageIndex = entry.pageIndex;
            slotIndex = entry.slotIndex;
          }
        }
        if (pageIndex === null || slotIndex === null) {
          const nextSlot = findNextOpenSlot(targetBinder, workingCards);
          pageIndex = nextSlot.pageIndex;
          slotIndex = nextSlot.slotIndex;
          if (nextSlot.needsNewPage) {
            targetBinder.pageCount = Math.max(targetBinder.pageCount, pageIndex + 1);
            await putBinder(targetBinder);
          }
        }
      }

      const newCard: CardRecord = {
        ...entry.card,
        id: generateId('card'),
        binderId: targetBinder ? targetBinder.id : null,
        pageIndex,
        slotIndex,
        createdAt: now,
        updatedAt: now,
      };
      await putCard(newCard);
      workingCards = [newCard, ...workingCards];
    }

    await refreshData();
    notify(
      entries.length === 1
        ? `Added "${entries[0].card.name}" to your collection.`
        : `Added ${entries.length} scanned cards to your collection.`
    );
  };

  const handleSaveCardDetail = async (updated: CardRecord, slotChanged: boolean) => {
    if (slotChanged) {
      await putCard(updated);
      await moveCardToSlot(updated.id, updated.binderId, updated.pageIndex, updated.slotIndex);
    } else {
      await putCard(updated);
    }
    await refreshData();
    notify(`Saved changes to "${updated.name}".`);
  };

  const handleDeleteCard = async (cardId: string) => {
    await deleteCard(cardId);
    await refreshData();
    notify('Card removed from collection.');
  };

  const handleImportBackup = async (backup: FolioBackupV1, mode: 'merge' | 'replace') => {
    const data = await importBackupJson(backup, mode);
    setBinders(data.binders);
    setCards(data.cards);
    if (backup.settings) {
      const merged = { ...settings, ...backup.settings, geminiApiKey: settings.geminiApiKey };
      setSettings(merged);
      saveSettings(merged);
    }
    setActiveBinderId(null);
  };

  const handleCommitSpreadsheetOrNotesImport = async (
    result: ImportedRowsResult,
    mode: 'merge' | 'replace'
  ) => {
    if (mode === 'replace') {
      await clearAllCollectionData();
    }
    for (const b of result.newBinders) {
      await putBinder(b);
    }
    for (const c of result.cards) {
      await putCard(c);
    }
    await refreshData();
    notify(
      `Imported ${result.cards.length} cards${result.newBinders.length > 0 ? ` and ${result.newBinders.length} binder(s)` : ''} (${mode}).`
    );
  };

  const handleQuickExportXlsx = (scopedCards: CardRecord[]) => {
    const bytes = exportCollectionToXlsxBuffer(scopedCards, binders);
    const blob = new Blob([bytes.buffer as ArrayBuffer], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `foliotcg-export-${new Date().toISOString().slice(0, 10)}.xlsx`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
    notify(`Exported ${scopedCards.length} cards to Excel (.xlsx).`);
  };

  const handleQuickCopyNotes = async (scopedCards: CardRecord[]) => {
    const notes = exportCollectionToNotes(scopedCards, binders, settings.currencySymbol);
    try {
      await navigator.clipboard.writeText(notes);
      notify(`Copied structured notes for ${scopedCards.length} cards to clipboard.`);
    } catch {
      setDataTransferTab('export');
      setDataTransferOpen(true);
    }
  };

  const handleResetDemo = async () => {
    const data = await resetToDemoData();
    setBinders(data.binders);
    setCards(data.cards);
    setActiveBinderId(null);
  };

  const handleClearAll = async () => {
    const data = await clearAllCollectionData();
    setBinders(data.binders);
    setCards(data.cards);
    setActiveBinderId(null);
  };

  const activeBinder = binders.find((b) => b.id === activeBinderId) ?? null;
  const unslottedCards = cards.filter((c) => c.binderId === null);

  return (
    <div className="app-shell">
      <AppHeader
        activeTab={activeTab}
        onSelectTab={(tab) => {
          setActiveTab(tab);
          if (tab === 'binders') setActiveBinderId(null);
        }}
        onOpenScanner={() => {
          setScannerTarget(activeBinder ? { binderId: activeBinder.id } : null);
          setScannerOpen(true);
        }}
        onOpenDataTransfer={() => {
          setDataTransferTab('export');
          setDataTransferOpen(true);
        }}
        onOpenBookletStudio={() => {
          setBookletBinderId(activeBinder ? activeBinder.id : 'all');
          setBookletOpen(true);
        }}
        onOpenSettings={() => setSettingsOpen(true)}
        theme={settings.theme}
        resolvedDark={resolvedDark}
        onQuickToggleTheme={handleQuickToggleTheme}
        cardCount={cards.length}
        binderCount={binders.length}
      />

      <main className="app-main">
        {loading ? (
          <div style={{ padding: '4rem 1rem', textAlign: 'center', color: 'var(--ink-secondary)' }}>
            Opening archival folio library…
          </div>
        ) : activeTab === 'binders' ? (
          activeBinder ? (
            <BinderSpread
              binder={activeBinder}
              cards={cards}
              unslottedCards={unslottedCards}
              currencySymbol={settings.currencySymbol}
              onBack={() => setActiveBinderId(null)}
              onSelectCard={(card) => setSelectedCard(card)}
              onChangeGridLayout={(b, layout) => void handleChangeGridLayout(b, layout)}
              onAddPages={(b) => void handleAddPages(b)}
              onEditBinder={(b) => {
                setEditingBinder(b);
                setBinderEditorOpen(true);
              }}
              onPrintBinder={(id) => {
                setBookletBinderId(id);
                setBookletOpen(true);
              }}
              onScanIntoSlot={(binderId, pageIndex, slotIndex) => {
                setScannerTarget({ binderId, pageIndex, slotIndex });
                setScannerOpen(true);
              }}
              onMoveCardToSlot={(cardId, binderId, pageIndex, slotIndex) =>
                void handleMoveCardToSlot(cardId, binderId, pageIndex, slotIndex)
              }
            />
          ) : (
            <BinderShelf
              binders={binders}
              cards={cards}
              currencySymbol={settings.currencySymbol}
              onOpenBinder={(id) => setActiveBinderId(id)}
              onCreateBinder={() => {
                setEditingBinder(null);
                setBinderEditorOpen(true);
              }}
              onEditBinder={(b) => {
                setEditingBinder(b);
                setBinderEditorOpen(true);
              }}
              onDeleteBinder={(b) => void handleDeleteBinder(b)}
              onPrintBinder={(id) => {
                setBookletBinderId(id);
                setBookletOpen(true);
              }}
              onOpenScanner={() => {
                setScannerTarget(binders[0] ? { binderId: binders[0].id } : null);
                setScannerOpen(true);
              }}
            />
          )
        ) : activeTab === 'dashboard' ? (
          <DashboardView
            cards={cards}
            binders={binders}
            currencySymbol={settings.currencySymbol}
            onSelectCard={(card) => setSelectedCard(card)}
            onQuickExportXlsx={handleQuickExportXlsx}
            onQuickCopyNotes={(scoped) => void handleQuickCopyNotes(scoped)}
            onOpenDataTransfer={(initial) => {
              setDataTransferTab(initial);
              setDataTransferOpen(true);
            }}
          />
        ) : (
          <VaultView
            cards={cards}
            binders={binders}
            currencySymbol={settings.currencySymbol}
            onSelectCard={(card) => setSelectedCard(card)}
            onSlotCardIntoBinder={(cardId, binderId) =>
              void handleSlotCardIntoBinder(cardId, binderId)
            }
            onAddManualCard={(card, binderId) =>
              void handleAddScannedOrManualCards([{ card, binderId }])
            }
          />
        )}
      </main>

      <ScannerModal
        open={scannerOpen}
        binders={binders}
        settings={settings}
        serverGeminiAvailable={serverGeminiAvailable}
        initialTarget={scannerTarget}
        onClose={() => setScannerOpen(false)}
        onAddCards={handleAddScannedOrManualCards}
      />

      <BinderEditorDialog
        open={binderEditorOpen}
        editingBinder={editingBinder}
        defaultGridLayout={settings.defaultGridLayout}
        onClose={() => setBinderEditorOpen(false)}
        onSave={(b) => void handleSaveBinder(b)}
      />

      <CardDetailDialog
        card={selectedCard}
        binders={binders}
        currencySymbol={settings.currencySymbol}
        onClose={() => setSelectedCard(null)}
        onSave={(updated, slotChanged) => void handleSaveCardDetail(updated, slotChanged)}
        onDelete={(id) => void handleDeleteCard(id)}
      />

      <BookletExportModal
        open={bookletOpen}
        binders={binders}
        cards={cards}
        settings={settings}
        initialBinderId={bookletBinderId}
        onClose={() => setBookletOpen(false)}
        onExportSuccess={(msg) => notify(msg)}
      />

      <DataTransferDialog
        open={dataTransferOpen}
        initialTab={dataTransferTab}
        cards={cards}
        binders={binders}
        currencySymbol={settings.currencySymbol}
        onClose={() => setDataTransferOpen(false)}
        onCommitImport={handleCommitSpreadsheetOrNotesImport}
        onNotify={notify}
      />

      <SettingsDialog
        open={settingsOpen}
        settings={settings}
        systemDark={systemDark}
        serverGeminiAvailable={serverGeminiAvailable}
        onClose={() => setSettingsOpen(false)}
        onUpdateSettings={handleUpdateSettings}
        onImportBackup={handleImportBackup}
        onResetDemo={handleResetDemo}
        onClearAll={handleClearAll}
        onNotify={notify}
      />

      {toast && (
        <div className="toast-banner" role="status" aria-live="polite">
          <CheckCircle2 size={17} color="var(--brass)" />
          <span>{toast}</span>
        </div>
      )}
    </div>
  );
}

export default App;
