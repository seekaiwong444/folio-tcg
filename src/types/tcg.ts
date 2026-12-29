export type TcgGame = 'onepiece' | 'pokemon' | 'mtg' | 'yugioh' | 'custom';

export type CardFinish =
  | 'Normal'
  | 'Foil'
  | 'Holo'
  | 'Reverse Holo'
  | 'Full Art'
  | '1st Edition'
  | 'Alt Art'
  | 'Parallel'
  | 'Manga Rare';

export type CardCondition = 'NM' | 'LP' | 'MP' | 'HP' | 'DMG';

export type GradingCompany = 'None' | 'PSA' | 'BGS' | 'CGC' | 'SGC';

export type GridLayout = '2x2' | '3x3' | '4x3';

export type BinderCoverTheme =
  | 'oxblood'
  | 'forest'
  | 'navy'
  | 'linen'
  | 'obsidian'
  | 'ochre';

export type BinderCoverTexture = 'leather' | 'linen' | 'velvet';

export type PreferredArtwork = 'scanned' | 'official';

export type ThemePreference = 'system' | 'light' | 'dark';

export type ScanEnginePreference = 'auto' | 'gemini' | 'ocr';

export interface CardGrading {
  company: GradingCompany;
  grade: string;
  certNumber?: string;
}

export interface CardRecord {
  id: string;
  name: string;
  game: TcgGame;
  setName: string;
  setCode: string;
  cardNumber: string;
  rarity: string;
  finish: CardFinish;
  condition: CardCondition;
  grading: CardGrading;
  quantity: number;
  purchasePrice: number | null;
  marketPrice: number | null;
  tags: string[];
  notes: string;
  scannedImageDataUrl?: string;
  officialImageUrl?: string;
  preferredImage: PreferredArtwork;
  binderId: string | null;
  pageIndex: number | null;
  slotIndex: number | null;
  createdAt: string;
  updatedAt: string;
}

export interface BinderRecord {
  id: string;
  name: string;
  subtitle: string;
  gameFocus: TcgGame | 'mixed';
  coverTheme: BinderCoverTheme;
  coverTexture: BinderCoverTexture;
  spineLabel: string;
  gridLayout: GridLayout;
  pageCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface CatalogMatch {
  id: string;
  name: string;
  game: TcgGame;
  setName: string;
  setCode: string;
  cardNumber: string;
  rarity: string;
  officialImageUrl?: string;
  marketPrice: number | null;
  source: 'scryfall' | 'tcgdex' | 'ygoprodeck' | 'local';
}

export interface ExtractedCardInfo {
  name: string;
  game: TcgGame;
  setName: string;
  setCode: string;
  cardNumber: string;
  rarity: string;
  estimatedFinish: CardFinish;
  estimatedCondition: CardCondition;
  confidence: number;
  detectedText: string;
}

export interface ScanResult {
  extracted: ExtractedCardInfo;
  matches: CatalogMatch[];
  engineUsed: 'gemini-server' | 'gemini-client' | 'tesseract-ocr' | 'heuristic';
  scannedImageDataUrl: string;
  durationMs: number;
  warning?: string;
}

export interface ScanQueueItem {
  id: string;
  fileName: string;
  previewDataUrl: string;
  status: 'queued' | 'scanning' | 'ready' | 'saved' | 'error';
  result?: ScanResult;
  selectedMatchIndex: number;
  draft: {
    name: string;
    game: TcgGame;
    setName: string;
    setCode: string;
    cardNumber: string;
    rarity: string;
    finish: CardFinish;
    condition: CardCondition;
    grading: CardGrading;
    quantity: number;
    purchasePrice: string;
    marketPrice: string;
    preferredImage: PreferredArtwork;
    tags: string[];
    notes: string;
  };
  errorMessage?: string;
}

export interface AppSettings {
  theme: ThemePreference;
  scanEngine: ScanEnginePreference;
  geminiApiKey: string;
  defaultGridLayout: GridLayout;
  collectorName: string;
  currencySymbol: string;
}

export interface FolioBackupV1 {
  version: 1;
  exportedAt: string;
  app: 'FolioTCG';
  binders: BinderRecord[];
  cards: CardRecord[];
  settings?: Partial<AppSettings>;
}

export type BookletLayoutStyle = 'binder-spread' | 'valuation-checklist';
export type BookletPaperSize = 'letter' | 'a4';
export type BookletArtPreference = 'preferred' | 'official' | 'scanned';

export interface BookletExportOptions {
  binderId: string | 'all';
  layout: BookletLayoutStyle;
  paperSize: BookletPaperSize;
  includeCoverPage: boolean;
  includePrices: boolean;
  includeNotes: boolean;
  artworkMode: BookletArtPreference;
  collectorName: string;
  customTitle?: string;
}

export const GRID_CONFIG: Record<GridLayout, { cols: number; rows: number; perPage: number; label: string }> = {
  '2x2': { cols: 2, rows: 2, perPage: 4, label: '2×2 Playfolio' },
  '3x3': { cols: 3, rows: 3, perPage: 9, label: '3×3 Archival' },
  '4x3': { cols: 4, rows: 3, perPage: 12, label: '4×3 Master Set' },
};

export const GAME_LABELS: Record<TcgGame, string> = {
  onepiece: 'One Piece Card Game',
  pokemon: 'Pokémon TCG',
  mtg: 'Magic: The Gathering',
  yugioh: 'Yu-Gi-Oh!',
  custom: 'Custom / Archive',
};

export const CARD_FINISHES: CardFinish[] = [
  'Normal',
  'Holo',
  'Foil',
  'Reverse Holo',
  'Full Art',
  '1st Edition',
  'Alt Art',
  'Parallel',
  'Manga Rare',
];

export const CARD_CONDITIONS: CardCondition[] = ['NM', 'LP', 'MP', 'HP', 'DMG'];

export const GRADING_COMPANIES: GradingCompany[] = ['None', 'PSA', 'BGS', 'CGC', 'SGC'];

export const PRESET_TAGS = ['Favorite', 'Trade', 'Wishlist', 'Duplicate', 'Graded Slab', 'Vintage'];

export function isFoilFinish(finish: CardFinish): boolean {
  return finish !== 'Normal';
}

export function getCardDisplayImage(card: Pick<CardRecord, 'preferredImage' | 'scannedImageDataUrl' | 'officialImageUrl'>): string | undefined {
  if (card.preferredImage === 'scanned') {
    return card.scannedImageDataUrl || card.officialImageUrl;
  }
  return card.officialImageUrl || card.scannedImageDataUrl;
}
