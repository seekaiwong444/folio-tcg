import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import {
  GRID_CONFIG,
  type AppSettings,
  type BinderRecord,
  type CardRecord,
  type FolioBackupV1,
} from '../types/tcg';
import { createStarterBinders, createStarterCards } from '../data/sampleData';

interface FolioDbSchema extends DBSchema {
  binders: {
    key: string;
    value: BinderRecord;
  };
  cards: {
    key: string;
    value: CardRecord;
    indexes: {
      'by-binder': string;
      'by-game': string;
    };
  };
  meta: {
    key: string;
    value: { key: string; value: unknown };
  };
}

const DB_NAME = 'folio-tcg-db';
const DB_VERSION = 1;
const SETTINGS_STORAGE_KEY = 'folio-tcg-settings-v1';
const THEME_STORAGE_KEY = 'folio-color-scheme';

export const DEFAULT_SETTINGS: AppSettings = {
  theme: 'system',
  scanEngine: 'auto',
  geminiApiKey: '',
  defaultGridLayout: '3x3',
  collectorName: 'Archivist',
  currencySymbol: '$',
};

let dbPromise: Promise<IDBPDatabase<FolioDbSchema>> | null = null;

// In-memory fallback for environments without IndexedDB (e.g., jsdom unit tests)
const memoryStore = {
  binders: new Map<string, BinderRecord>(),
  cards: new Map<string, CardRecord>(),
  meta: new Map<string, unknown>(),
};

function hasIndexedDb(): boolean {
  return typeof indexedDB !== 'undefined';
}

async function getDb(): Promise<IDBPDatabase<FolioDbSchema> | null> {
  if (!hasIndexedDb()) return null;
  if (!dbPromise) {
    dbPromise = openDB<FolioDbSchema>(DB_NAME, DB_VERSION, {
      upgrade(db) {
        if (!db.objectStoreNames.contains('binders')) {
          db.createObjectStore('binders', { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains('cards')) {
          const cardStore = db.createObjectStore('cards', { keyPath: 'id' });
          cardStore.createIndex('by-binder', 'binderId');
          cardStore.createIndex('by-game', 'game');
        }
        if (!db.objectStoreNames.contains('meta')) {
          db.createObjectStore('meta', { keyPath: 'key' });
        }
      },
    });
  }
  return dbPromise;
}

export function generateId(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}-${crypto.randomUUID().slice(0, 12)}`;
  }
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

export function loadSettings(): AppSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (!raw) {
      const savedTheme = localStorage.getItem(THEME_STORAGE_KEY);
      if (savedTheme === 'light' || savedTheme === 'dark') {
        return { ...DEFAULT_SETTINGS, theme: savedTheme };
      }
      return { ...DEFAULT_SETTINGS };
    }
    const parsed = JSON.parse(raw) as Partial<AppSettings>;
    return { ...DEFAULT_SETTINGS, ...parsed };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export function saveSettings(next: AppSettings): void {
  try {
    localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(next));
    if (next.theme === 'system') {
      localStorage.removeItem(THEME_STORAGE_KEY);
    } else {
      localStorage.setItem(THEME_STORAGE_KEY, next.theme);
    }
  } catch {
    // Ignore storage quota / blocked storage errors
  }

  if (typeof document !== 'undefined') {
    const meta = document.querySelector<HTMLMetaElement>('meta[name="color-scheme"]');
    if (meta) {
      meta.content = next.theme === 'system' ? 'light dark' : next.theme;
    }
  }
}

export async function initializeFolioData(): Promise<{
  binders: BinderRecord[];
  cards: CardRecord[];
}> {
  const db = await getDb();
  if (!db) {
    if (!memoryStore.meta.get('initialized')) {
      for (const b of createStarterBinders()) memoryStore.binders.set(b.id, b);
      for (const c of createStarterCards()) memoryStore.cards.set(c.id, c);
      memoryStore.meta.set('initialized', true);
    }
    return {
      binders: Array.from(memoryStore.binders.values()),
      cards: Array.from(memoryStore.cards.values()),
    };
  }

  const initialized = await db.get('meta', 'initialized');
  if (!initialized) {
    const tx = db.transaction(['binders', 'cards', 'meta'], 'readwrite');
    for (const binder of createStarterBinders()) {
      await tx.objectStore('binders').put(binder);
    }
    for (const card of createStarterCards()) {
      await tx.objectStore('cards').put(card);
    }
    await tx.objectStore('meta').put({ key: 'initialized', value: true });
    await tx.done;
  }

  const [binders, cards] = await Promise.all([db.getAll('binders'), db.getAll('cards')]);
  return {
    binders: sortBinders(binders),
    cards: sortCards(cards),
  };
}

function sortBinders(binders: BinderRecord[]): BinderRecord[] {
  return [...binders].sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

function sortCards(cards: CardRecord[]): CardRecord[] {
  return [...cards].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

export async function getAllData(): Promise<{
  binders: BinderRecord[];
  cards: CardRecord[];
}> {
  const db = await getDb();
  if (!db) {
    return {
      binders: sortBinders(Array.from(memoryStore.binders.values())),
      cards: sortCards(Array.from(memoryStore.cards.values())),
    };
  }
  const [binders, cards] = await Promise.all([db.getAll('binders'), db.getAll('cards')]);
  return { binders: sortBinders(binders), cards: sortCards(cards) };
}

export async function putBinder(binder: BinderRecord): Promise<BinderRecord> {
  const updated: BinderRecord = { ...binder, updatedAt: new Date().toISOString() };
  const db = await getDb();
  if (!db) {
    memoryStore.binders.set(updated.id, updated);
    return updated;
  }
  await db.put('binders', updated);
  return updated;
}

export async function deleteBinder(binderId: string): Promise<void> {
  const db = await getDb();
  if (!db) {
    memoryStore.binders.delete(binderId);
    for (const [id, card] of memoryStore.cards.entries()) {
      if (card.binderId === binderId) {
        memoryStore.cards.set(id, {
          ...card,
          binderId: null,
          pageIndex: null,
          slotIndex: null,
          updatedAt: new Date().toISOString(),
        });
      }
    }
    return;
  }
  const tx = db.transaction(['binders', 'cards'], 'readwrite');
  await tx.objectStore('binders').delete(binderId);
  const allCards = await tx.objectStore('cards').getAll();
  for (const card of allCards) {
    if (card.binderId === binderId) {
      await tx.objectStore('cards').put({
        ...card,
        binderId: null,
        pageIndex: null,
        slotIndex: null,
        updatedAt: new Date().toISOString(),
      });
    }
  }
  await tx.done;
}

export async function putCard(card: CardRecord): Promise<CardRecord> {
  const updated: CardRecord = { ...card, updatedAt: new Date().toISOString() };
  const db = await getDb();
  if (!db) {
    memoryStore.cards.set(updated.id, updated);
    return updated;
  }
  await db.put('cards', updated);
  return updated;
}

export async function deleteCard(cardId: string): Promise<void> {
  const db = await getDb();
  if (!db) {
    memoryStore.cards.delete(cardId);
    return;
  }
  await db.delete('cards', cardId);
}

/**
 * Finds the first available (pageIndex, slotIndex) in a binder given its grid layout.
 */
export function findNextOpenSlot(
  binder: BinderRecord,
  cards: CardRecord[]
): { pageIndex: number; slotIndex: number; needsNewPage: boolean } {
  const perPage = GRID_CONFIG[binder.gridLayout].perPage;
  const occupied = new Set<string>();
  let maxPage = Math.max(binder.pageCount - 1, 0);

  for (const card of cards) {
    if (card.binderId === binder.id && card.pageIndex !== null && card.slotIndex !== null) {
      occupied.add(`${card.pageIndex}:${card.slotIndex}`);
      if (card.pageIndex > maxPage) maxPage = card.pageIndex;
    }
  }

  for (let p = 0; p <= maxPage; p++) {
    for (let s = 0; s < perPage; s++) {
      if (!occupied.has(`${p}:${s}`)) {
        return { pageIndex: p, slotIndex: s, needsNewPage: p >= binder.pageCount };
      }
    }
  }

  return {
    pageIndex: maxPage + 1,
    slotIndex: 0,
    needsNewPage: true,
  };
}

/**
 * Moves a card into a target binder pocket. If another card occupies the target pocket,
 * cleanly swaps their positions (or unslots the occupant if the dragged card was unslotted).
 */
export async function moveCardToSlot(
  cardId: string,
  targetBinderId: string | null,
  targetPageIndex: number | null,
  targetSlotIndex: number | null
): Promise<{ binders: BinderRecord[]; cards: CardRecord[] }> {
  const { binders, cards } = await getAllData();
  const moving = cards.find((c) => c.id === cardId);
  if (!moving) return { binders, cards };

  const now = new Date().toISOString();
  const prevBinderId = moving.binderId;
  const prevPage = moving.pageIndex;
  const prevSlot = moving.slotIndex;

  if (
    prevBinderId === targetBinderId &&
    prevPage === targetPageIndex &&
    prevSlot === targetSlotIndex
  ) {
    return { binders, cards };
  }

  const occupant =
    targetBinderId !== null && targetPageIndex !== null && targetSlotIndex !== null
      ? cards.find(
          (c) =>
            c.id !== cardId &&
            c.binderId === targetBinderId &&
            c.pageIndex === targetPageIndex &&
            c.slotIndex === targetSlotIndex
        )
      : undefined;

  const updatedMoving: CardRecord = {
    ...moving,
    binderId: targetBinderId,
    pageIndex: targetPageIndex,
    slotIndex: targetSlotIndex,
    updatedAt: now,
  };

  await putCard(updatedMoving);

  if (occupant) {
    const updatedOccupant: CardRecord = {
      ...occupant,
      binderId: prevBinderId,
      pageIndex: prevPage,
      slotIndex: prevSlot,
      updatedAt: now,
    };
    await putCard(updatedOccupant);
  }

  // Ensure target binder has enough pages
  if (targetBinderId && targetPageIndex !== null) {
    const targetBinder = binders.find((b) => b.id === targetBinderId);
    if (targetBinder && targetPageIndex >= targetBinder.pageCount) {
      await putBinder({
        ...targetBinder,
        pageCount: targetPageIndex + 1,
      });
    }
  }

  return getAllData();
}

/**
 * Updates a binder's grid layout and reflows its slotted cards sequentially so
 * no card is stranded beyond the new per-page pocket capacity.
 */
export async function reflowBinderCardsForLayout(
  binderId: string,
  nextLayout: BinderRecord['gridLayout']
): Promise<{ binders: BinderRecord[]; cards: CardRecord[] }> {
  const { binders, cards } = await getAllData();
  const binder = binders.find((b) => b.id === binderId);
  if (!binder) return { binders, cards };

  const perPage = GRID_CONFIG[nextLayout].perPage;
  const binderCards = cards
    .filter((c) => c.binderId === binderId)
    .sort((a, b) => {
      const pa = a.pageIndex ?? 999;
      const pb = b.pageIndex ?? 999;
      if (pa !== pb) return pa - pb;
      return (a.slotIndex ?? 999) - (b.slotIndex ?? 999);
    });

  const now = new Date().toISOString();
  for (let i = 0; i < binderCards.length; i++) {
    const nextPage = Math.floor(i / perPage);
    const nextSlot = i % perPage;
    if (binderCards[i].pageIndex !== nextPage || binderCards[i].slotIndex !== nextSlot) {
      await putCard({
        ...binderCards[i],
        pageIndex: nextPage,
        slotIndex: nextSlot,
        updatedAt: now,
      });
    }
  }

  const neededPages = Math.max(2, Math.ceil(binderCards.length / perPage));
  await putBinder({
    ...binder,
    gridLayout: nextLayout,
    pageCount: Math.max(binder.pageCount, neededPages % 2 === 0 ? neededPages : neededPages + 1),
  });

  return getAllData();
}

export async function exportBackupJson(): Promise<FolioBackupV1> {
  const { binders, cards } = await getAllData();
  const settings = loadSettings();
  // Strip API key from exported backup for safety
  const safeSettings: Partial<AppSettings> = {
    theme: settings.theme,
    scanEngine: settings.scanEngine,
    defaultGridLayout: settings.defaultGridLayout,
    collectorName: settings.collectorName,
    currencySymbol: settings.currencySymbol,
  };
  return {
    version: 1,
    exportedAt: new Date().toISOString(),
    app: 'FolioTCG',
    binders,
    cards,
    settings: safeSettings,
  };
}

export function validateBackupPayload(raw: unknown): FolioBackupV1 {
  if (!raw || typeof raw !== 'object') {
    throw new Error('Backup file is not a valid JSON object.');
  }
  const obj = raw as Record<string, unknown>;
  if (obj.app !== 'FolioTCG' || obj.version !== 1) {
    throw new Error('Unsupported backup format. Expected FolioTCG backup version 1.');
  }
  if (!Array.isArray(obj.binders) || !Array.isArray(obj.cards)) {
    throw new Error('Backup payload is missing binders or cards arrays.');
  }
  return obj as unknown as FolioBackupV1;
}

export async function importBackupJson(
  backup: FolioBackupV1,
  mode: 'merge' | 'replace'
): Promise<{ binders: BinderRecord[]; cards: CardRecord[] }> {
  const db = await getDb();
  if (!db) {
    if (mode === 'replace') {
      memoryStore.binders.clear();
      memoryStore.cards.clear();
    }
    for (const b of backup.binders) memoryStore.binders.set(b.id, b);
    for (const c of backup.cards) memoryStore.cards.set(c.id, c);
    memoryStore.meta.set('initialized', true);
    return getAllData();
  }

  const tx = db.transaction(['binders', 'cards', 'meta'], 'readwrite');
  if (mode === 'replace') {
    await tx.objectStore('binders').clear();
    await tx.objectStore('cards').clear();
  }
  for (const binder of backup.binders) {
    await tx.objectStore('binders').put(binder);
  }
  for (const card of backup.cards) {
    await tx.objectStore('cards').put(card);
  }
  await tx.objectStore('meta').put({ key: 'initialized', value: true });
  await tx.done;

  return getAllData();
}

export async function resetToDemoData(): Promise<{
  binders: BinderRecord[];
  cards: CardRecord[];
}> {
  const backup: FolioBackupV1 = {
    version: 1,
    exportedAt: new Date().toISOString(),
    app: 'FolioTCG',
    binders: createStarterBinders(),
    cards: createStarterCards(),
  };
  return importBackupJson(backup, 'replace');
}

export async function clearAllCollectionData(): Promise<{
  binders: BinderRecord[];
  cards: CardRecord[];
}> {
  const backup: FolioBackupV1 = {
    version: 1,
    exportedAt: new Date().toISOString(),
    app: 'FolioTCG',
    binders: [],
    cards: [],
  };
  return importBackupJson(backup, 'replace');
}
