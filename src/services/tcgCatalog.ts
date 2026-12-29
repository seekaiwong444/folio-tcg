import { LOCAL_CATALOG_INDEX } from '../data/sampleData';
import type { CatalogMatch, TcgGame } from '../types/tcg';

const REQUEST_TIMEOUT_MS = 5500;

async function fetchJsonWithTimeout<T>(url: string, timeoutMs = REQUEST_TIMEOUT_MS): Promise<T | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { signal: controller.signal });
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

function normalizeToken(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}

export function searchLocalCatalog(query: string, gameFilter?: TcgGame | 'all'): CatalogMatch[] {
  const clean = normalizeToken(query);
  const tokens = clean.split(' ').filter((t) => t.length >= 2);

  return LOCAL_CATALOG_INDEX.filter((item) => {
    if (gameFilter && gameFilter !== 'all' && item.game !== gameFilter) return false;
    if (!clean) return true;
    const haystack = normalizeToken(
      `${item.name} ${item.setName} ${item.setCode} ${item.cardNumber} ${item.rarity}`
    );
    if (haystack.includes(clean)) return true;
    return tokens.some((tok) => haystack.includes(tok));
  })
    .map((item) => {
      const nameNorm = normalizeToken(item.name);
      let score = 0;
      if (clean && nameNorm === clean) score += 100;
      else if (clean && nameNorm.includes(clean)) score += 60;
      else if (clean && clean.includes(nameNorm)) score += 55;
      for (const tok of tokens) {
        if (nameNorm.includes(tok)) score += 20;
        if (normalizeToken(item.cardNumber).includes(tok)) score += 30;
        if (normalizeToken(item.setCode).includes(tok)) score += 15;
      }
      return { item, score };
    })
    .sort((a, b) => b.score - a.score)
    .map((entry) => entry.item);
}

interface ScryfallSearchResponse {
  data?: Array<{
    id: string;
    name: string;
    set_name?: string;
    set?: string;
    collector_number?: string;
    rarity?: string;
    image_uris?: { normal?: string; large?: string };
    card_faces?: Array<{ image_uris?: { normal?: string } }>;
    prices?: { usd?: string | null; usd_foil?: string | null };
  }>;
}

export async function searchScryfall(query: string): Promise<CatalogMatch[]> {
  if (!query.trim()) return [];
  const url = `https://api.scryfall.com/cards/search?q=${encodeURIComponent(query.trim())}&unique=prints`;
  const data = await fetchJsonWithTimeout<ScryfallSearchResponse>(url);
  if (!data?.data) return [];

  return data.data.slice(0, 6).map((c) => {
    const img = c.image_uris?.normal ?? c.image_uris?.large ?? c.card_faces?.[0]?.image_uris?.normal;
    const priceStr = c.prices?.usd ?? c.prices?.usd_foil;
    const parsedPrice = priceStr ? Number.parseFloat(priceStr) : NaN;
    return {
      id: `scryfall-${c.id}`,
      name: c.name,
      game: 'mtg',
      setName: c.set_name || 'Magic: The Gathering',
      setCode: (c.set || '').toUpperCase(),
      cardNumber: c.collector_number || '',
      rarity: c.rarity ? c.rarity[0].toUpperCase() + c.rarity.slice(1) : 'Rare',
      officialImageUrl: img,
      marketPrice: Number.isFinite(parsedPrice) ? parsedPrice : null,
      source: 'scryfall',
    };
  });
}

interface TcgdexCardBrief {
  id: string;
  localId?: string;
  name: string;
  image?: string;
}

export async function searchPokemonTcgdex(query: string): Promise<CatalogMatch[]> {
  if (!query.trim()) return [];
  const url = `https://api.tcgdex.net/v2/en/cards?name=${encodeURIComponent(query.trim())}`;
  const data = await fetchJsonWithTimeout<TcgdexCardBrief[]>(url);
  if (!Array.isArray(data)) return [];

  return data
    .filter((c) => c.image)
    .slice(0, 6)
    .map((c) => {
      const setCode = c.id.split('-')[0]?.toUpperCase() || 'PKMN';
      return {
        id: `tcgdex-${c.id}`,
        name: c.name,
        game: 'pokemon',
        setName: `Pokémon ${setCode}`,
        setCode,
        cardNumber: c.localId || c.id,
        rarity: 'Collector Rare',
        officialImageUrl: `${c.image}/high.webp`,
        marketPrice: null,
        source: 'tcgdex',
      };
    });
}

interface YgoProDeckResponse {
  data?: Array<{
    id: number;
    name: string;
    card_sets?: Array<{ set_name?: string; set_code?: string; set_rarity?: string }>;
    card_images?: Array<{ image_url?: string }>;
    card_prices?: Array<{ tcgplayer_price?: string; cardmarket_price?: string }>;
  }>;
}

export async function searchYgoProDeck(query: string): Promise<CatalogMatch[]> {
  if (!query.trim()) return [];
  const url = `https://db.ygoprodeck.com/api/v7/cardinfo.php?fname=${encodeURIComponent(query.trim())}&num=6&offset=0`;
  const data = await fetchJsonWithTimeout<YgoProDeckResponse>(url);
  if (!data?.data) return [];

  return data.data.slice(0, 6).map((c) => {
    const firstSet = c.card_sets?.[0];
    const priceStr = c.card_prices?.[0]?.tcgplayer_price || c.card_prices?.[0]?.cardmarket_price;
    const parsedPrice = priceStr ? Number.parseFloat(priceStr) : NaN;
    return {
      id: `ygo-${c.id}`,
      name: c.name,
      game: 'yugioh',
      setName: firstSet?.set_name || 'Yu-Gi-Oh! Official Card Game',
      setCode: firstSet?.set_code?.split('-')[0] || 'YGO',
      cardNumber: firstSet?.set_code || String(c.id),
      rarity: firstSet?.set_rarity || 'Ultra Rare',
      officialImageUrl: c.card_images?.[0]?.image_url,
      marketPrice: Number.isFinite(parsedPrice) && parsedPrice > 0 ? parsedPrice : null,
      source: 'ygoprodeck',
    };
  });
}

interface OptcgCardEntry {
  card_name?: string;
  card_set_id?: string;
  set_name?: string;
  set_id?: string;
  rarity?: string;
  card_image?: string;
  market_price?: number | string | null;
}

export async function searchOnePieceCatalog(query: string): Promise<CatalogMatch[]> {
  if (!query.trim()) return [];
  const trimmed = query.trim();
  const codeMatch = trimmed.match(/\b((?:OP|ST|EB|PRB)\d{2}-\d{3})\b/i);
  const url = codeMatch
    ? `https://optcgapi.com/api/sets/card/${encodeURIComponent(codeMatch[1].toUpperCase())}/`
    : `https://optcgapi.com/api/sets/filtered/?card_name=${encodeURIComponent(trimmed)}`;

  const data = await fetchJsonWithTimeout<OptcgCardEntry[] | OptcgCardEntry>(url);
  if (!data) return [];
  const list = Array.isArray(data) ? data : [data];

  return list.slice(0, 6).map((c, idx) => {
    const num = c.card_set_id || '';
    const setCode = c.set_id || num.split('-')[0] || 'OP';
    const price =
      typeof c.market_price === 'number'
        ? c.market_price
        : c.market_price
          ? Number.parseFloat(String(c.market_price))
          : NaN;
    return {
      id: `optcg-${num || idx}`,
      name: c.card_name || trimmed,
      game: 'onepiece',
      setName: c.set_name || `One Piece ${setCode}`,
      setCode: setCode.toUpperCase(),
      cardNumber: num,
      rarity: c.rarity || 'SR',
      officialImageUrl: c.card_image,
      marketPrice: Number.isFinite(price) && price > 0 ? price : null,
      source: 'local',
    };
  });
}

export async function searchMultiTcgCatalog(
  query: string,
  game: TcgGame | 'all' = 'all',
  options?: { includeRemote?: boolean }
): Promise<CatalogMatch[]> {
  const includeRemote = options?.includeRemote ?? true;
  const localMatches = searchLocalCatalog(query, game);

  if (!includeRemote || !query.trim() || game === 'custom') {
    return localMatches;
  }

  const remoteTasks: Array<Promise<CatalogMatch[]>> = [];
  if (game === 'all' || game === 'onepiece') remoteTasks.push(searchOnePieceCatalog(query));
  if (game === 'all' || game === 'mtg') remoteTasks.push(searchScryfall(query));
  if (game === 'all' || game === 'pokemon') remoteTasks.push(searchPokemonTcgdex(query));
  if (game === 'all' || game === 'yugioh') remoteTasks.push(searchYgoProDeck(query));

  const remoteResults = (await Promise.all(remoteTasks)).flat();

  // Deduplicate by normalized name + game + setCode, keeping local archival entries prioritized when exact
  const seen = new Set<string>();
  const combined: CatalogMatch[] = [];
  for (const item of [...localMatches, ...remoteResults]) {
    const key = `${item.game}:${normalizeToken(item.name)}:${normalizeToken(item.cardNumber || item.setCode)}`;
    if (!seen.has(key)) {
      seen.add(key);
      combined.push(item);
    }
  }

  return combined.slice(0, 12);
}
